<?php

namespace App\Services;

use App\Exceptions\GmailReconnectRequiredException;
use App\Models\GmailSetting;
use Google\Client as GoogleClient;
use Google\Service\Gmail;
use RuntimeException;
use Throwable;

class GoogleClientFactory
{
    /**
     * Create a configured base Google Client with minimum Gmail read-only scope.
     */
    public function make(): GoogleClient
    {
        $clientId = config('services.google.client_id');
        $clientSecret = config('services.google.client_secret');
        $redirectUri = config('services.google.redirect', '/auth/google/callback');

        if (empty($clientId) || empty($clientSecret)) {
            throw new RuntimeException('Konfigurasi Google OAuth (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) belum lengkap.');
        }

        if (str_starts_with((string) $redirectUri, '/')) {
            $redirectUri = url($redirectUri);
        } elseif (!app()->runningInConsole() && request()->getHost() !== 'localhost' && str_contains((string) $redirectUri, 'localhost')) {
            // Support ngrok / custom preview domains when APP_URL is still localhost
            $path = parse_url((string) $redirectUri, PHP_URL_PATH) ?: '/auth/google/callback';
            $redirectUri = rtrim(request()->getSchemeAndHttpHost(), '/') . $path;
        }

        $client = new GoogleClient();
        $client->setApplicationName(config('app.name', 'Baraya News'));
        $client->setClientId($clientId);
        $client->setClientSecret($clientSecret);
        $client->setRedirectUri($redirectUri);
        $client->setScopes([Gmail::GMAIL_READONLY]);
        $client->setAccessType('offline');
        $client->setIncludeGrantedScopes(true);

        return $client;
    }

    /**
     * Create a Google Client configured for the centralized OAuth authorization redirect.
     */
    public function makeForAuth(string $state): GoogleClient
    {
        $client = $this->make();
        $client->setState($state);
        $client->setPrompt('consent select_account');
        $client->setLoginHint(GmailSetting::centralEmail());

        return $client;
    }

    /**
     * Create an authenticated Google Client for the centralized GmailSetting,
     * refreshing the access token automatically when expired.
     */
    public function makeForSetting(GmailSetting $setting): GoogleClient
    {
        $centralEmail = GmailSetting::centralEmail();

        if (strtolower((string) $setting->email) !== $centralEmail) {
            throw new GmailReconnectRequiredException("Koneksi Gmail tidak sesuai dengan akun pusat ({$centralEmail}).");
        }

        $storedToken = $setting->token;

        if (!is_array($storedToken) || empty($storedToken['access_token'])) {
            throw new GmailReconnectRequiredException('Token Gmail pusat tidak ditemukan. Silakan hubungi administrator untuk menghubungkan ulang.');
        }

        $client = $this->make();
        $client->setAccessToken($storedToken);

        if ($client->isAccessTokenExpired()) {
            $refreshToken = $storedToken['refresh_token'] ?? $client->getRefreshToken();

            if (empty($refreshToken)) {
                throw new GmailReconnectRequiredException('Refresh token Gmail pusat tidak tersedia. Administrator perlu menghubungkan ulang Gmail.');
            }

            try {
                $newToken = $client->fetchAccessTokenWithRefreshToken($refreshToken);
            } catch (Throwable) {
                throw new GmailReconnectRequiredException('Gagal memperbarui sesi Gmail pusat. Administrator perlu menghubungkan ulang Gmail.');
            }

            if (!is_array($newToken) || isset($newToken['error']) || empty($newToken['access_token'])) {
                throw new GmailReconnectRequiredException('Akses Gmail pusat telah kedaluwarsa atau dicabut. Administrator perlu menghubungkan ulang Gmail.');
            }

            $mergedToken = array_merge($storedToken, $newToken);

            // Preserve existing refresh_token if Google does not issue a new one
            if (empty($mergedToken['refresh_token'])) {
                $mergedToken['refresh_token'] = $refreshToken;
            }

            $setting->update(['token' => $mergedToken]);
            $client->setAccessToken($mergedToken);
        }

        return $client;
    }
}
