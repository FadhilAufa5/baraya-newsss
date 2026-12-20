<?php

namespace App\Http\Controllers;

use App\Models\SocialAccount;
use App\Models\User;
use App\Models\UserProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;
use Spatie\Permission\Models\Role;
use Throwable;

class OAuthController extends Controller
{
    /**
     * Redirect to the specified OAuth provider.
     */
    public function redirect(Request $request, string $provider)
    {
        if (!in_array($provider, ['github', 'google', 'facebook'], true)) {
            abort(404);
        }

        if ($provider === 'google') {
            $request->session()->forget(['gmail_oauth_state', 'gmail_oauth_user_id']);
        }

        $returnTo = $this->resolveReturnTo($request);
        if ($returnTo !== null) {
            $request->session()->put('oauth_return_to', $returnTo);
        }

        $clientId = config("services.{$provider}.client_id");
        $clientSecret = config("services.{$provider}.client_secret");
        if (empty($clientId) || empty($clientSecret)) {
            return redirect($returnTo ?? route('login'))->with([
                'error' => 'Login ' . ucfirst($provider) . ' belum dikonfigurasi pada server.',
                'flash' => [
                    'toast' => [
                        'type' => 'error',
                        'message' => 'Login ' . ucfirst($provider) . ' belum dikonfigurasi.',
                    ],
                ],
            ]);
        }

        try {
            $driver = Socialite::driver($provider);
            $redirectUrl = $this->resolveRedirectUrl($request, $provider);

            if ($redirectUrl !== null && method_exists($driver, 'redirectUrl')) {
                $driver->redirectUrl($redirectUrl);
            }

            return $driver->redirect();
        } catch (Throwable $e) {
            Log::warning('OAuth redirect initialization failed', [
                'provider' => $provider,
                'error' => $e->getMessage(),
            ]);

            return redirect($returnTo ?? route('login'))->with([
                'error' => 'Gagal menghubungkan ke layanan login ' . ucfirst($provider) . '. Silakan coba lagi.',
                'flash' => [
                    'toast' => [
                        'type' => 'error',
                        'message' => 'Gagal menghubungkan ke ' . ucfirst($provider) . '. Silakan coba lagi.',
                    ],
                ],
            ]);
        }
    }

    /**
     * Handle provider authentication callback.
     */
    public function callback(string $provider)
    {
        if (!in_array($provider, ['github', 'google', 'facebook'], true)) {
            abort(404);
        }

        $request = request();
        $returnTo = $this->sanitizeLocalPath((string) $request->session()->pull('oauth_return_to', ''));

        if ($request->filled('error')) {
            return redirect($returnTo ?? route('login'))->with([
                'error' => 'Login dengan ' . ucfirst($provider) . ' dibatalkan.',
                'flash' => [
                    'toast' => [
                        'type' => 'error',
                        'message' => 'Login dengan ' . ucfirst($provider) . ' dibatalkan.',
                    ],
                ],
            ]);
        }

        try {
            $driver = Socialite::driver($provider);
            $redirectUrl = $this->resolveRedirectUrl($request, $provider);

            if ($redirectUrl !== null && method_exists($driver, 'redirectUrl')) {
                $driver->redirectUrl($redirectUrl);
            }

            $socialiteUser = $driver->user();

            $user = DB::transaction(function () use ($socialiteUser, $provider) {
                $providerUserId = (string) $socialiteUser->getId();
                $socialiteEmail = trim((string) $socialiteUser->getEmail());

                // Find existing social account with a valid user
                $account = SocialAccount::where([
                    'provider' => $provider,
                    'provider_user_id' => $providerUserId,
                ])->first();

                if ($account && $account->user) {
                    $account->update([
                        'token' => $socialiteUser->token,
                        'refresh_token' => $socialiteUser->refreshToken ?: $account->refresh_token,
                    ]);

                    if ($account->user->email_verified_at === null) {
                        $account->user->forceFill(['email_verified_at' => now()])->save();
                    }

                    return $account->user;
                }

                if ($account && !$account->user) {
                    $account->delete();
                }

                // Check if user already exists with the same email
                $user = $socialiteEmail !== ''
                    ? User::whereRaw('LOWER(email) = ?', [strtolower($socialiteEmail)])->first()
                    : null;

                if (!$user) {
                    Role::firstOrCreate(['name' => 'Subscriber', 'guard_name' => 'web']);

                    $user = User::create([
                        'name' => $socialiteUser->getName() ?: $socialiteUser->getNickname() ?: 'Pembaca',
                        'email' => $socialiteEmail !== '' ? strtolower($socialiteEmail) : ($providerUserId . '@' . $provider . '.local'),
                        'password' => Hash::make(Str::random(32)),
                    ]);
                    $user->forceFill(['email_verified_at' => now()])->save();

                    $user->assignRole('Subscriber');
                } elseif ($user->email_verified_at === null) {
                    $user->forceFill(['email_verified_at' => now()])->save();
                }

                UserProfile::firstOrCreate(
                    ['user_id' => $user->id],
                    ['avatar' => $socialiteUser->getAvatar()],
                );

                SocialAccount::updateOrCreate(
                    [
                        'provider' => $provider,
                        'provider_user_id' => $providerUserId,
                    ],
                    [
                        'user_id' => $user->id,
                        'token' => $socialiteUser->token,
                        'refresh_token' => $socialiteUser->refreshToken,
                    ],
                );

                return $user;
            });

            Auth::login($user, true);
            $request->session()->regenerate();

            if ($provider === 'google') {
                return redirect($returnTo ?: '/')->with([
                    'flash' => [
                        'toast' => [
                            'type' => 'success',
                            'message' => 'Berhasil masuk! Anda dapat membaca berita dan meninggalkan komentar.',
                        ],
                    ],
                ]);
            }

            return redirect($returnTo ?: route('dashboard'));
        } catch (Throwable $e) {
            Log::error('OAuth callback failed', [
                'provider' => $provider,
                'exception' => get_class($e),
                'error' => $e->getMessage(),
            ]);

            return redirect($returnTo ?? route('login'))->with([
                'error' => 'Gagal masuk menggunakan ' . ucfirst($provider) . '. Silakan coba lagi.',
                'flash' => [
                    'toast' => [
                        'type' => 'error',
                        'message' => 'Gagal masuk menggunakan ' . ucfirst($provider) . '. Silakan coba lagi.',
                    ],
                ],
            ]);
        }
    }

    /**
     * Resolve the OAuth callback URL matching the active host/scheme when needed.
     */
    private function resolveRedirectUrl(Request $request, string $provider): ?string
    {
        $configured = (string) config("services.{$provider}.redirect", "/auth/{$provider}/callback");

        if ($configured === '') {
            return rtrim($request->getSchemeAndHttpHost(), '/') . "/auth/{$provider}/callback";
        }

        if (str_starts_with($configured, '/')) {
            return rtrim($request->getSchemeAndHttpHost(), '/') . $configured;
        }

        $configuredHost = parse_url($configured, PHP_URL_HOST);
        $requestHost = $request->getHost();

        if ($configuredHost === 'localhost' && $requestHost !== 'localhost') {
            $path = parse_url($configured, PHP_URL_PATH) ?: "/auth/{$provider}/callback";

            return rtrim($request->getSchemeAndHttpHost(), '/') . $path;
        }

        // Ensure HTTPS scheme in production if proxy terminates TLS
        if (app()->isProduction() && str_starts_with($configured, 'http://')) {
            return 'https://' . substr($configured, strlen('http://'));
        }

        return $configured;
    }

    /**
     * Determine safe in-app return path from query string or Referer header.
     */
    private function resolveReturnTo(Request $request): ?string
    {
        $candidate = (string) ($request->query('redirect_to') ?: $request->headers->get('referer', ''));

        return $this->sanitizeLocalPath($candidate);
    }

    /**
     * Accept only relative paths (or same-host URLs converted to relative paths)
     * and never redirect back into auth endpoints.
     */
    private function sanitizeLocalPath(string $url): ?string
    {
        $url = trim($url);
        if ($url === '') {
            return null;
        }

        if (str_starts_with($url, '/')) {
            if (str_starts_with($url, '//')) {
                return null;
            }
            $path = $url;
        } else {
            $parsed = parse_url($url);
            if (!is_array($parsed) || empty($parsed['host'])) {
                return null;
            }

            $currentHost = request()->getHost();
            $appHost = parse_url((string) config('app.url'), PHP_URL_HOST);

            if ($parsed['host'] !== $currentHost && $parsed['host'] !== $appHost) {
                return null;
            }

            $path = ($parsed['path'] ?? '/')
                . (!empty($parsed['query']) ? '?' . $parsed['query'] : '')
                . (!empty($parsed['fragment']) ? '#' . $parsed['fragment'] : '');
        }

        if (str_starts_with($path, '/auth/') || str_starts_with($path, '/login') || str_starts_with($path, '/gmail/')) {
            return null;
        }

        return $path;
    }
}
