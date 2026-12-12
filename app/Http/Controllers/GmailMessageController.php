<?php

namespace App\Http\Controllers;

use App\Exceptions\GmailReconnectRequiredException;
use App\Models\GmailSetting;
use App\Services\GmailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;
use RuntimeException;
use Throwable;

class GmailMessageController extends Controller
{
    public function __construct(
        private readonly GmailService $gmailService,
    ) {
    }

    /**
     * List centralized Gmail INBOX messages for authorized BarayaNews users.
     */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view email');

        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:200'],
            'pageToken' => ['nullable', 'string', 'max:256'],
            'maxResults' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        $centralEmail = GmailSetting::centralEmail();
        $canManageGmail = $request->user()?->can('manage gmail') ?? false;
        $setting = GmailSetting::current();

        if (!$setting) {
            return response()->json([
                'connected' => false,
                'requires_reconnect' => false,
                'email' => $centralEmail,
                'central_email' => $centralEmail,
                'can_manage_gmail' => $canManageGmail,
                'message' => "Akun Gmail pusat ({$centralEmail}) belum dihubungkan oleh administrator.",
            ], 401);
        }

        try {
            $result = $this->gmailService->listInboxMessages(
                setting: $setting,
                query: $validated['q'] ?? null,
                pageToken: $validated['pageToken'] ?? null,
                maxResults: (int) ($validated['maxResults'] ?? 20),
            );

            return response()->json([
                'connected' => true,
                'email' => $setting->email,
                'central_email' => $centralEmail,
                'can_manage_gmail' => $canManageGmail,
                'messages' => $result['messages'],
                'next_page_token' => $result['next_page_token'],
                'result_size_estimate' => $result['result_size_estimate'],
                'counts' => $result['counts'],
            ]);
        } catch (GmailReconnectRequiredException $e) {
            return response()->json([
                'connected' => false,
                'requires_reconnect' => true,
                'email' => $setting->email,
                'central_email' => $centralEmail,
                'can_manage_gmail' => $canManageGmail,
                'message' => $e->getMessage(),
            ], 401);
        } catch (RuntimeException $e) {
            $status = in_array($e->getCode(), [403, 404, 429, 502], true) ? (int) $e->getCode() : 502;

            Log::warning('Central Gmail API list error', [
                'user_id' => Auth::id(),
                'status' => $status,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'connected' => true,
                'email' => $setting->email,
                'message' => $e->getMessage(),
            ], $status);
        } catch (Throwable $e) {
            Log::error('Unexpected central Gmail list error', [
                'user_id' => Auth::id(),
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'connected' => true,
                'email' => $setting->email,
                'message' => 'Gagal memuat daftar email Gmail pusat.',
            ], 502);
        }
    }

    /**
     * Fetch detailed Gmail message content from the centralized mailbox.
     */
    public function show(Request $request, string $id): JsonResponse
    {
        Gate::authorize('view email');

        if (!preg_match('/^[A-Za-z0-9_-]{8,128}$/', $id)) {
            return response()->json([
                'message' => 'Format ID email Gmail tidak valid.',
            ], 422);
        }

        $centralEmail = GmailSetting::centralEmail();
        $canManageGmail = $request->user()?->can('manage gmail') ?? false;
        $setting = GmailSetting::current();

        if (!$setting) {
            return response()->json([
                'connected' => false,
                'requires_reconnect' => false,
                'email' => $centralEmail,
                'central_email' => $centralEmail,
                'can_manage_gmail' => $canManageGmail,
                'message' => "Akun Gmail pusat ({$centralEmail}) belum dihubungkan oleh administrator.",
            ], 401);
        }

        try {
            $message = $this->gmailService->getMessageDetail($setting, $id, Auth::id());

            return response()->json([
                'connected' => true,
                'email' => $setting->email,
                'message' => $message,
            ]);
        } catch (GmailReconnectRequiredException $e) {
            return response()->json([
                'connected' => false,
                'requires_reconnect' => true,
                'email' => $setting->email,
                'central_email' => $centralEmail,
                'can_manage_gmail' => $canManageGmail,
                'message' => $e->getMessage(),
            ], 401);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 422);
        } catch (RuntimeException $e) {
            $status = in_array($e->getCode(), [403, 404, 429, 502], true) ? (int) $e->getCode() : 502;

            Log::warning('Central Gmail API message detail error', [
                'user_id' => Auth::id(),
                'message_id' => $id,
                'status' => $status,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'connected' => true,
                'message' => $e->getMessage(),
            ], $status);
        } catch (Throwable $e) {
            Log::error('Unexpected central Gmail message detail error', [
                'user_id' => Auth::id(),
                'message_id' => $id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'connected' => true,
                'message' => 'Gagal memuat isi email Gmail pusat.',
            ], 502);
        }
    }

    /**
     * Stream or download an image attachment from the centralized Gmail mailbox.
     */
    public function attachment(Request $request, string $id, string $attachmentId): Response|JsonResponse
    {
        Gate::authorize('view email');

        if (!preg_match('/^[A-Za-z0-9_-]{8,128}$/', $id) || !preg_match('/^[A-Za-z0-9_-]{8,512}$/', $attachmentId)) {
            return response()->json([
                'message' => 'Format ID lampiran Gmail tidak valid.',
            ], 422);
        }

        $setting = GmailSetting::current();
        if (!$setting) {
            return response()->json([
                'message' => 'Akun Gmail pusat belum terhubung.',
            ], 401);
        }

        try {
            $attachment = $this->gmailService->getAttachment($setting, $id, $attachmentId);
            $bytes = $attachment['data'];

            $finfo = new \finfo(FILEINFO_MIME_TYPE);
            $detectedMime = $finfo->buffer($bytes) ?: 'application/octet-stream';

            $safeInlineImageMimes = [
                'image/jpeg',
                'image/png',
                'image/gif',
                'image/webp',
                'image/bmp',
            ];

            $isDownload = $request->boolean('download');
            $rawFilename = (string) $request->query('filename', 'gambar');
            $cleanFilename = preg_replace('/[^A-Za-z0-9._-]/', '_', basename($rawFilename)) ?: 'gambar';

            if (!str_contains($cleanFilename, '.') && str_starts_with($detectedMime, 'image/')) {
                $ext = explode('/', $detectedMime)[1] ?? 'png';
                $cleanFilename .= '.' . ($ext === 'jpeg' ? 'jpg' : $ext);
            }

            // Force attachment download for non-safe-raster types (e.g. SVG) to prevent XSS
            $dispositionType = ($isDownload || !in_array($detectedMime, $safeInlineImageMimes, true))
                ? 'attachment'
                : 'inline';

            return response($bytes, 200, [
                'Content-Type' => $detectedMime,
                'Content-Length' => (string) strlen($bytes),
                'Content-Disposition' => "{$dispositionType}; filename=\"{$cleanFilename}\"",
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, max-age=1800',
            ]);
        } catch (GmailReconnectRequiredException $e) {
            return response()->json([
                'connected' => false,
                'requires_reconnect' => true,
                'message' => $e->getMessage(),
            ], 401);
        } catch (RuntimeException $e) {
            $status = in_array($e->getCode(), [403, 404, 429, 502], true) ? (int) $e->getCode() : 502;

            return response()->json(['message' => $e->getMessage()], $status);
        } catch (Throwable $e) {
            Log::error('Unexpected central Gmail attachment error', [
                'user_id' => Auth::id(),
                'message_id' => $id,
                'error' => $e->getMessage(),
            ]);

            return response()->json(['message' => 'Gagal mengunduh lampiran gambar Gmail.'], 502);
        }
    }
}
