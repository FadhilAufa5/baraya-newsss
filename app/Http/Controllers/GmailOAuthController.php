<?php

namespace App\Http\Controllers;

use App\Models\GmailSetting;
use App\Services\GoogleClientFactory;
use Google\Service\Exception as GoogleServiceException;
use Google\Service\Gmail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

class GmailOAuthController extends Controller
{
    public function __construct(
        private readonly GoogleClientFactory $clientFactory,
    ) {
    }

    /**
     * Redirect an authorized administrator to Google's OAuth 2.0 consent screen
     * to connect the centralized BarayaNews Gmail mailbox.
     */
    public function connect(Request $request): RedirectResponse
    {
        Gate::authorize('manage gmail');

        try {
            $state = Str::random(40);

            $request->session()->put('gmail_oauth_state', $state);
            $request->session()->put('gmail_oauth_user_id', Auth::id());

            $client = $this->clientFactory->makeForAuth($state);

            return redirect()->away($client->createAuthUrl());
        } catch (Throwable $e) {
            Log::warning('Central Gmail OAuth connect initialization failed', [
                'user_id' => Auth::id(),
                'error' => $e->getMessage(),
            ]);

            return to_route('email.index')->with('error', 'Gagal memulai koneksi Gmail pusat. Periksa konfigurasi Google OAuth.');
        }
    }

    /**
     * Handle Google OAuth 2.0 callback on /auth/google/callback.
     * Supports centralized Gmail OAuth (administrator-only) while preserving
     * existing Socialite Google login when gmail_oauth_state is absent.
     */
    public function callback(Request $request): mixed
    {
        if (!$request->session()->has('gmail_oauth_state')) {
            return app(OAuthController::class)->callback('google');
        }

        $expectedState = (string) $request->session()->pull('gmail_oauth_state', '');
        $expectedUserId = $request->session()->pull('gmail_oauth_user_id');

        if (!Auth::check() || (int) $expectedUserId !== (int) Auth::id()) {
            return redirect()->route('login')->with('error', 'Sesi login tidak valid. Silakan masuk kembali untuk menghubungkan Gmail pusat.');
        }

        Gate::authorize('manage gmail');

        if ($request->filled('error')) {
            return to_route('email.index')->with('error', 'Koneksi Gmail pusat dibatalkan atau izin akses ditolak.');
        }

        $incomingState = (string) $request->query('state', '');
        if ($expectedState === '' || $incomingState === '' || !hash_equals($expectedState, $incomingState)) {
            return to_route('email.index')->with('error', 'Validasi state OAuth gagal. Silakan coba hubungkan Gmail pusat lagi.');
        }

        $code = (string) $request->query('code', '');
        if ($code === '') {
            return to_route('email.index')->with('error', 'Kode otorisasi Google tidak ditemukan.');
        }

        try {
            $client = $this->clientFactory->make();
            $token = $client->fetchAccessTokenWithAuthCode($code);

            if (!is_array($token) || isset($token['error']) || empty($token['access_token'])) {
                return to_route('email.index')->with('error', 'Gagal mendapatkan token akses Gmail dari Google.');
            }

            $client->setAccessToken($token);
            $gmail = new Gmail($client);
            $profile = $gmail->users->getProfile('me');
            $gmailEmail = strtolower(trim((string) $profile->getEmailAddress()));
            $centralEmail = GmailSetting::centralEmail();

            // Strictly allow ONLY the configured centralized Gmail address
            if ($gmailEmail !== $centralEmail) {
                Log::warning('Rejected non-central Gmail connection attempt', [
                    'user_id' => Auth::id(),
                    'attempted_email' => $gmailEmail,
                ]);

                return to_route('email.index')->with(
                    'error',
                    "Koneksi ditolak. Hanya akun Gmail pusat ({$centralEmail}) yang diizinkan, bukan {$gmailEmail}."
                );
            }

            $existingSetting = GmailSetting::whereRaw('LOWER(email) = ?', [$centralEmail])->first();

            // Preserve existing refresh_token if Google does not return a new one
            if (empty($token['refresh_token']) && !empty($existingSetting?->token['refresh_token'])) {
                $token['refresh_token'] = $existingSetting->token['refresh_token'];
            }

            // Ensure only a single centralized record exists
            GmailSetting::whereRaw('LOWER(email) != ?', [$centralEmail])->delete();

            GmailSetting::updateOrCreate(
                ['email' => $centralEmail],
                [
                    'token' => $token,
                    'connected_at' => now(),
                ],
            );

            return to_route('email.index')->with([
                'success' => "Akun Gmail pusat ({$centralEmail}) berhasil terhubung.",
                'flash' => [
                    'toast' => [
                        'type' => 'success',
                        'message' => "Akun Gmail pusat ({$centralEmail}) berhasil terhubung.",
                    ],
                ],
            ]);
        } catch (GoogleServiceException $e) {
            $reason = $e->getErrors()[0]['reason'] ?? '';
            Log::warning('Central Gmail OAuth Google service error', [
                'user_id' => Auth::id(),
                'code' => $e->getCode(),
                'reason' => $reason,
            ]);

            $message = in_array($reason, ['accessNotConfigured', 'SERVICE_DISABLED'], true) || str_contains($e->getMessage(), 'has not been used in project')
                ? 'Gmail API belum diaktifkan di Google Cloud Console. Silakan aktifkan Gmail API lalu coba lagi.'
                : 'Gagal mengambil profil Gmail dari Google. Pastikan Gmail API sudah aktif.';

            return to_route('email.index')->with('error', $message);
        } catch (Throwable $e) {
            Log::warning('Central Gmail OAuth callback exchange failed', [
                'user_id' => Auth::id(),
                'error' => $e->getMessage(),
            ]);

            return to_route('email.index')->with('error', 'Terjadi kesalahan saat menghubungkan akun Gmail pusat. Silakan coba lagi.');
        }
    }

    /**
     * Return centralized Gmail connection status for authorized users without exposing tokens.
     */
    public function status(Request $request): JsonResponse
    {
        Gate::authorize('view email');

        $centralEmail = GmailSetting::centralEmail();
        $setting = GmailSetting::current();

        return response()->json([
            'connected' => $setting !== null && !empty($setting->token['access_token']),
            'email' => $setting?->email ?? $centralEmail,
            'central_email' => $centralEmail,
            'connected_at' => $setting?->connected_at?->toIso8601String(),
            'can_manage_gmail' => $request->user()?->can('manage gmail') ?? false,
        ]);
    }
}
