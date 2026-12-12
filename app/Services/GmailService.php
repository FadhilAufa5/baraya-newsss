<?php

namespace App\Services;

use App\Exceptions\GmailReconnectRequiredException;
use App\Models\GmailMessageRead;
use App\Models\GmailSetting;
use Carbon\Carbon;
use Google\Service\Exception as GoogleServiceException;
use Google\Service\Gmail;
use Google\Service\Gmail\Message;
use Google\Service\Gmail\MessagePart;
use InvalidArgumentException;
use RuntimeException;
use Throwable;

class GmailService
{
    public function __construct(
        private readonly GoogleClientFactory $clientFactory,
    ) {
    }

    /**
     * Fetch the connected centralized Gmail profile via users.getProfile.
     */
    public function getProfile(GmailSetting $setting): array
    {
        $client = $this->clientFactory->makeForSetting($setting);
        $gmail = new Gmail($client);

        try {
            $profile = $gmail->users->getProfile('me');

            return [
                'email' => $profile->getEmailAddress(),
                'messages_total' => (int) $profile->getMessagesTotal(),
                'threads_total' => (int) $profile->getThreadsTotal(),
            ];
        } catch (GoogleServiceException $e) {
            $this->handleGoogleException($e);
        }
    }

    /**
     * Fetch centralized inbox messages (metadata only for fast listing) with optional search query and pageToken.
     */
    public function listInboxMessages(
        GmailSetting $setting,
        ?string $query = null,
        ?string $pageToken = null,
        int $maxResults = 20,
    ): array {
        $client = $this->clientFactory->makeForSetting($setting);
        $gmail = new Gmail($client);

        $maxResults = max(1, min(50, $maxResults));

        $params = [
            'labelIds' => ['INBOX'],
            'maxResults' => $maxResults,
        ];

        $trimmedQuery = trim((string) $query);
        if ($trimmedQuery !== '') {
            $params['q'] = $trimmedQuery;
        }

        if ($pageToken !== null && $pageToken !== '') {
            $params['pageToken'] = $pageToken;
        }

        try {
            $listResponse = $gmail->users_messages->listUsersMessages('me', $params);
            $messageRefs = $listResponse->getMessages() ?? [];
            $nextPageToken = $listResponse->getNextPageToken();
            $resultSizeEstimate = (int) ($listResponse->getResultSizeEstimate() ?? 0);

            $stats = $this->fetchInboxStats($gmail, $resultSizeEstimate);

            if (empty($messageRefs)) {
                $stats['unread'] = $this->applyLocalUnreadAdjustment($setting->email, $stats['unread']);

                return [
                    'messages' => [],
                    'next_page_token' => $nextPageToken,
                    'result_size_estimate' => $resultSizeEstimate,
                    'counts' => $stats,
                ];
            }

            $messages = $this->fetchMessageMetadataBatch($gmail, $messageRefs);
            $messages = $this->applyReadTrackingToMessages($setting->email, $messages);
            $stats['unread'] = $this->applyLocalUnreadAdjustment($setting->email, $stats['unread']);

            return [
                'messages' => $messages,
                'next_page_token' => $nextPageToken,
                'result_size_estimate' => $resultSizeEstimate,
                'counts' => $stats,
            ];
        } catch (GoogleServiceException $e) {
            $this->handleGoogleException($e);
        }
    }

    /**
     * Fetch full detail of a single Gmail message from the centralized inbox
     * and persist its read status in the shared mailbox read ledger.
     */
    public function getMessageDetail(GmailSetting $setting, string $messageId, ?int $userId = null): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{8,128}$/', $messageId)) {
            throw new InvalidArgumentException('ID pesan Gmail tidak valid.');
        }

        $client = $this->clientFactory->makeForSetting($setting);
        $gmail = new Gmail($client);

        try {
            $message = $gmail->users_messages->get('me', $messageId, [
                'format' => 'full',
            ]);

            $formatted = $this->formatFullMessage($message);
            $gmailIsUnread = !($formatted['is_read'] ?? true);

            $newlyMarkedRead = $this->markMessageRead($setting->email, $messageId, $gmailIsUnread, $userId);
            $formatted['is_read'] = true;
            $formatted['read_in_app'] = true;
            $formatted['newly_marked_read'] = $newlyMarkedRead;

            return $formatted;
        } catch (GoogleServiceException $e) {
            $this->handleGoogleException($e);
        }
    }

    /**
     * Record a Gmail message as read in BarayaNews without requiring gmail.modify scope.
     */
    private function markMessageRead(string $gmailEmail, string $messageId, bool $wasGmailUnread, ?int $userId): bool
    {
        $existing = GmailMessageRead::where('gmail_email', $gmailEmail)
            ->where('message_id', $messageId)
            ->first();

        if (!$existing) {
            GmailMessageRead::create([
                'gmail_email' => $gmailEmail,
                'message_id' => $messageId,
                'was_gmail_unread' => $wasGmailUnread,
                'read_by_user_id' => $userId,
                'read_at' => now(),
            ]);

            return $wasGmailUnread;
        }

        if (!$wasGmailUnread && $existing->was_gmail_unread) {
            $existing->update(['was_gmail_unread' => false]);
        }

        return false;
    }

    /**
     * Overlay persisted BarayaNews read states onto fetched Gmail metadata messages
     * and synchronize any messages that were subsequently read directly in Gmail web.
     */
    private function applyReadTrackingToMessages(string $gmailEmail, array $messages): array
    {
        $ids = array_values(array_filter(array_map(fn (array $m) => $m['id'] ?? null, $messages)));
        if (empty($ids)) {
            return $messages;
        }

        $readMap = GmailMessageRead::where('gmail_email', $gmailEmail)
            ->whereIn('message_id', $ids)
            ->get()
            ->keyBy('message_id');

        foreach ($messages as &$msg) {
            $id = $msg['id'] ?? '';
            $record = $readMap->get($id);

            if ($record) {
                if (($msg['is_read'] ?? false) && $record->was_gmail_unread) {
                    $record->update(['was_gmail_unread' => false]);
                }

                $msg['is_read'] = true;
                $msg['read_in_app'] = true;
                $msg['read_at'] = $record->read_at?->toIso8601String();
            } else {
                $msg['read_in_app'] = false;
                $msg['read_at'] = null;
            }
        }
        unset($msg);

        return $messages;
    }

    /**
     * Subtract messages already opened inside BarayaNews from Gmail's INBOX unread count.
     */
    private function applyLocalUnreadAdjustment(string $gmailEmail, int $gmailUnread): int
    {
        $locallyReadUnreadCount = GmailMessageRead::where('gmail_email', $gmailEmail)
            ->where('was_gmail_unread', true)
            ->count();

        return max(0, $gmailUnread - $locallyReadUnreadCount);
    }

    /**
     * Fetch binary attachment content from Gmail API for an image/attachment part.
     *
     * @return array{data: string, size: int}
     */
    public function getAttachment(GmailSetting $setting, string $messageId, string $attachmentId): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{8,128}$/', $messageId)) {
            throw new InvalidArgumentException('ID pesan Gmail tidak valid.');
        }

        if (!preg_match('/^[A-Za-z0-9_-]{8,512}$/', $attachmentId)) {
            throw new InvalidArgumentException('ID lampiran Gmail tidak valid.');
        }

        $client = $this->clientFactory->makeForSetting($setting);
        $gmail = new Gmail($client);

        try {
            $attachment = $gmail->users_messages_attachments->get('me', $messageId, $attachmentId);
            $rawData = (string) $attachment->getData();
            $bytes = $this->decodeBase64Url($rawData);

            return [
                'data' => $bytes,
                'size' => strlen($bytes),
            ];
        } catch (GoogleServiceException $e) {
            $this->handleGoogleException($e);
        }
    }

    /**
     * Fetch INBOX label totals (messagesTotal and messagesUnread).
     */
    private function fetchInboxStats(Gmail $gmail, int $fallbackEstimate): array
    {
        try {
            $label = $gmail->users_labels->get('me', 'INBOX');

            return [
                'inbox' => (int) ($label->getMessagesTotal() ?? $fallbackEstimate),
                'unread' => (int) ($label->getMessagesUnread() ?? 0),
            ];
        } catch (Throwable) {
            return [
                'inbox' => $fallbackEstimate,
                'unread' => 0,
            ];
        }
    }

    /**
     * Fetch metadata for a list of message references in a single HTTP batch request.
     * Falls back to sequential metadata requests if batching fails.
     *
     * @param  array<int, Message>  $messageRefs
     */
    private function fetchMessageMetadataBatch(Gmail $gmail, array $messageRefs): array
    {
        $client = $gmail->getClient();
        $fetchedById = [];
        $optParams = [
            'format' => 'metadata',
            'metadataHeaders' => ['From', 'Subject', 'Date'],
        ];

        try {
            $client->setUseBatch(true);
            $batch = $gmail->createBatch();

            foreach ($messageRefs as $ref) {
                $id = $ref->getId();
                if ($id) {
                    $request = $gmail->users_messages->get('me', $id, $optParams);
                    $batch->add($request, $id);
                }
            }

            $results = $batch->execute() ?? [];
            $client->setUseBatch(false);

            foreach ($results as $key => $item) {
                if ($item instanceof Message && $item->getId()) {
                    $fetchedById[$item->getId()] = $item;
                } elseif (is_string($key) && str_starts_with($key, 'response-') && $item instanceof Message) {
                    $id = substr($key, strlen('response-'));
                    $fetchedById[$id] = $item;
                }
            }
        } catch (Throwable) {
            $client->setUseBatch(false);
        }

        if (empty($fetchedById)) {
            foreach ($messageRefs as $ref) {
                $id = $ref->getId();
                if (!$id) {
                    continue;
                }
                try {
                    $fetchedById[$id] = $gmail->users_messages->get('me', $id, $optParams);
                } catch (Throwable) {
                    // Skip individual unreadable messages without breaking the inbox list
                }
            }
        }

        $formatted = [];
        foreach ($messageRefs as $ref) {
            $id = $ref->getId();
            if ($id && isset($fetchedById[$id])) {
                $formatted[] = $this->formatMetadataMessage($fetchedById[$id]);
            }
        }

        return $formatted;
    }

    private function formatMetadataMessage(Message $message): array
    {
        $payload = $message->getPayload();
        $headers = $this->extractHeaders($payload?->getHeaders() ?? []);
        $labelIds = $message->getLabelIds() ?? [];

        [$fromName, $fromEmail] = $this->parseAddress($headers['from'] ?? '');
        $dateInfo = $this->formatDateInfo($headers['date'] ?? null, $message->getInternalDate());

        return [
            'id' => $message->getId(),
            'thread_id' => $message->getThreadId(),
            'from_name' => $fromName,
            'from_email' => $fromEmail,
            'from_raw' => $headers['from'] ?? '',
            'subject' => $this->decodeMimeHeader($headers['subject'] ?? ''),
            'snippet' => html_entity_decode((string) $message->getSnippet(), ENT_QUOTES | ENT_HTML5, 'UTF-8'),
            'is_read' => !in_array('UNREAD', $labelIds, true),
            'is_starred' => in_array('STARRED', $labelIds, true),
            'date_short' => $dateInfo['short'],
            'date_full' => $dateInfo['full'],
            'timestamp' => $dateInfo['timestamp'],
        ];
    }

    private function formatFullMessage(Message $message): array
    {
        $payload = $message->getPayload();
        $headers = $this->extractHeaders($payload?->getHeaders() ?? []);
        $labelIds = $message->getLabelIds() ?? [];

        [$fromName, $fromEmail] = $this->parseAddress($headers['from'] ?? '');
        $dateInfo = $this->formatDateInfo($headers['date'] ?? null, $message->getInternalDate());

        $extracted = [
            'html_parts' => [],
            'text_parts' => [],
            'images' => [],
            'cid_map' => [],
        ];

        if ($payload) {
            $this->extractMimeParts($payload, (string) $message->getId(), $extracted);
        }

        $bodyHtml = !empty($extracted['html_parts'])
            ? implode("\n<hr class=\"my-4 border-gray-200\" />\n", $extracted['html_parts'])
            : null;
        $bodyText = !empty($extracted['text_parts'])
            ? implode("\n\n", $extracted['text_parts'])
            : null;

        if ($bodyHtml !== null && !empty($extracted['cid_map'])) {
            $bodyHtml = $this->replaceCidImages($bodyHtml, $extracted['cid_map']);
        }

        return [
            'id' => $message->getId(),
            'thread_id' => $message->getThreadId(),
            'from_name' => $fromName,
            'from_email' => $fromEmail,
            'from_raw' => $this->decodeMimeHeader($headers['from'] ?? ''),
            'to' => $this->decodeMimeHeader($headers['to'] ?? ''),
            'cc' => $this->decodeMimeHeader($headers['cc'] ?? ''),
            'subject' => $this->decodeMimeHeader($headers['subject'] ?? ''),
            'snippet' => html_entity_decode((string) $message->getSnippet(), ENT_QUOTES | ENT_HTML5, 'UTF-8'),
            'is_read' => !in_array('UNREAD', $labelIds, true),
            'is_starred' => in_array('STARRED', $labelIds, true),
            'date_short' => $dateInfo['short'],
            'date_full' => $dateInfo['full'],
            'body_html' => $bodyHtml,
            'body_text' => $bodyText,
            'images' => $extracted['images'],
        ];
    }

    /**
     * Recursively extract HTML/plain bodies and image attachments (inline CID + attached files).
     *
     * @param  array{html_parts: string[], text_parts: string[], images: array<int, array<string, mixed>>, cid_map: array<string, string>}  $extracted
     */
    private function extractMimeParts(MessagePart $part, string $messageId, array &$extracted): void
    {
        $mimeType = strtolower((string) $part->getMimeType());
        $headers = $this->extractHeaders($part->getHeaders() ?? []);
        $disposition = strtolower((string) ($headers['content-disposition'] ?? ''));
        $rawContentId = trim((string) ($headers['content-id'] ?? ''));
        $contentId = trim($rawContentId, "<> \t\n\r\0\x0B");

        // Collect all image parts (inline cid images and image attachments)
        if (str_starts_with($mimeType, 'image/')) {
            $body = $part->getBody();
            $attachmentId = $body?->getAttachmentId();
            $inlineData = $body?->getData();
            $rawFilename = $this->decodeMimeHeader((string) $part->getFilename());

            if ($rawFilename === '') {
                $ext = explode('/', $mimeType)[1] ?? 'png';
                $ext = preg_replace('/[^a-z0-9]/i', '', explode(';', $ext)[0]) ?: 'png';
                $rawFilename = ($contentId !== '' ? preg_replace('/[^a-zA-Z0-9._-]/', '_', $contentId) : 'gambar') . '.' . $ext;
            }

            $imageUrl = null;
            $downloadUrl = null;

            if ($attachmentId) {
                $encodedName = urlencode($rawFilename);
                $imageUrl = "/gmail/messages/{$messageId}/attachments/{$attachmentId}?filename={$encodedName}";
                $downloadUrl = "/gmail/messages/{$messageId}/attachments/{$attachmentId}?download=1&filename={$encodedName}";
            } elseif (is_string($inlineData) && $inlineData !== '') {
                $standardBase64 = base64_encode($this->decodeBase64Url($inlineData));
                $imageUrl = "data:{$mimeType};base64,{$standardBase64}";
                $downloadUrl = $imageUrl;
            }

            if ($imageUrl !== null) {
                if ($contentId !== '') {
                    $extracted['cid_map'][$contentId] = $imageUrl;
                }

                $extracted['images'][] = [
                    'id' => $attachmentId ?: ($contentId ?: (string) count($extracted['images'])),
                    'attachment_id' => $attachmentId,
                    'filename' => $rawFilename,
                    'mime_type' => $mimeType,
                    'size' => (int) ($body?->getSize() ?? 0),
                    'is_inline' => $contentId !== '' || str_starts_with($disposition, 'inline'),
                    'url' => $imageUrl,
                    'download_url' => $downloadUrl,
                ];
            }

            return;
        }

        // Skip non-image file attachments when collecting readable message bodies
        if (str_starts_with($disposition, 'attachment')) {
            return;
        }

        $bodyData = $part->getBody()?->getData();
        if (is_string($bodyData) && $bodyData !== '') {
            $decoded = $this->decodeBase64Url($bodyData);
            $decoded = $this->normalizeCharset($decoded, $headers['content-type'] ?? '');

            if ($mimeType === 'text/html' && trim($decoded) !== '') {
                $extracted['html_parts'][] = $decoded;
            } elseif ($mimeType === 'text/plain' && trim($decoded) !== '') {
                $extracted['text_parts'][] = $decoded;
            }
        }

        $subParts = $part->getParts();
        if (is_array($subParts)) {
            foreach ($subParts as $subPart) {
                if ($subPart instanceof MessagePart) {
                    $this->extractMimeParts($subPart, $messageId, $extracted);
                }
            }
        }
    }

    /**
     * Replace cid: inline image references with authenticated proxy URLs.
     *
     * @param  array<string, string>  $cidMap
     */
    private function replaceCidImages(string $html, array $cidMap): string
    {
        return (string) preg_replace_callback(
            '/cid:([^"\'\s>]+)/i',
            function (array $matches) use ($cidMap): string {
                $cid = urldecode($matches[1]);
                if (isset($cidMap[$cid])) {
                    return $cidMap[$cid];
                }
                foreach ($cidMap as $key => $url) {
                    if (strcasecmp($key, $cid) === 0) {
                        return $url;
                    }
                }

                return $matches[0];
            },
            $html,
        );
    }

    private function extractHeaders(array $headers): array
    {
        $map = [];
        foreach ($headers as $header) {
            $name = strtolower((string) $header->getName());
            if ($name !== '' && !isset($map[$name])) {
                $map[$name] = (string) $header->getValue();
            }
        }

        return $map;
    }

    /**
     * @return array{0: ?string, 1: string}
     */
    private function parseAddress(string $raw): array
    {
        $decoded = trim($this->decodeMimeHeader($raw));
        if ($decoded === '') {
            return [null, ''];
        }

        if (preg_match('/^(.*)<([^<>]+)>$/', $decoded, $matches)) {
            $name = trim($matches[1], " \t\n\r\0\x0B\"'");
            $email = trim($matches[2]);

            return [$name !== '' ? $name : null, $email];
        }

        return [null, $decoded];
    }

    private function decodeBase64Url(string $data): string
    {
        $replaced = strtr($data, '-_', '+/');
        $padding = strlen($replaced) % 4;
        if ($padding > 0) {
            $replaced .= str_repeat('=', 4 - $padding);
        }

        $decoded = base64_decode($replaced, true);

        return $decoded !== false ? $decoded : '';
    }

    private function normalizeCharset(string $content, string $contentType): string
    {
        if ($content === '') {
            return '';
        }

        if (preg_match('/charset=["\']?([A-Za-z0-9._-]+)["\']?/i', $contentType, $matches)) {
            $charset = strtoupper($matches[1]);
            if ($charset !== 'UTF-8' && $charset !== 'UTF8') {
                $converted = @mb_convert_encoding($content, 'UTF-8', $charset);
                if (is_string($converted)) {
                    return $converted;
                }
            }
        }

        return mb_convert_encoding($content, 'UTF-8', 'UTF-8');
    }

    private function decodeMimeHeader(string $value): string
    {
        if ($value === '' || !str_contains($value, '=?')) {
            return $value;
        }

        $decoded = @mb_decode_mimeheader($value);

        return is_string($decoded) && $decoded !== '' ? $decoded : $value;
    }

    /**
     * @return array{short: string, full: string, timestamp: int}
     */
    private function formatDateInfo(?string $dateHeader, ?string $internalDateMs): array
    {
        $carbon = null;

        if ($dateHeader) {
            try {
                $cleaned = preg_replace('/\s*\([^)]*\)\s*$/', '', trim($dateHeader));
                $carbon = Carbon::parse($cleaned)->setTimezone(config('app.timezone', 'Asia/Jakarta'));
            } catch (Throwable) {
                $carbon = null;
            }
        }

        if (!$carbon && $internalDateMs && is_numeric($internalDateMs)) {
            $carbon = Carbon::createFromTimestampMs((int) $internalDateMs)
                ->setTimezone(config('app.timezone', 'Asia/Jakarta'));
        }

        if (!$carbon) {
            return ['short' => '', 'full' => '', 'timestamp' => 0];
        }

        return [
            'short' => $carbon->isToday()
                ? $carbon->format('H:i')
                : $carbon->translatedFormat('d M Y'),
            'full' => $carbon->translatedFormat('d M Y, H:i'),
            'timestamp' => $carbon->getTimestamp(),
        ];
    }

    /**
     * @throws GmailReconnectRequiredException
     * @throws RuntimeException
     */
    private function handleGoogleException(GoogleServiceException $e): never
    {
        $code = (int) $e->getCode();
        $errors = $e->getErrors();
        $reason = $errors[0]['reason'] ?? '';

        if ($code === 401 || in_array($reason, ['authError', 'invalidCredentials'], true)) {
            throw new GmailReconnectRequiredException('Otorisasi Gmail pusat tidak valid atau kedaluwarsa. Administrator perlu menghubungkan ulang Gmail.');
        }

        if ($code === 429 || in_array($reason, ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded'], true)) {
            throw new RuntimeException('Batas kuota Gmail API tercapai sementara. Silakan coba lagi beberapa saat.', 429);
        }

        if ($code === 404) {
            throw new RuntimeException('Email tidak ditemukan di Gmail pusat.', 404);
        }

        if ($code === 403) {
            throw new RuntimeException('Akses ke Gmail API ditolak atau API belum diaktifkan di Google Cloud Console.', 403);
        }

        throw new RuntimeException('Terjadi kesalahan saat berkomunikasi dengan Gmail API.', 502);
    }
}
