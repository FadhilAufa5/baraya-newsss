<?php

namespace App\Jobs;

use App\Mail\WeeklyNewsletterMail;
use App\Models\NewsletterCampaign;
use App\Models\NewsletterDelivery;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Throwable;

class SendWeeklyNewsletterJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * Backoff intervals in seconds between retries.
     *
     * @var array<int>
     */
    public array $backoff = [60, 300, 900];

    public int $timeout = 60;

    public function __construct(
        public int $deliveryId,
    ) {}

    public function handle(): void
    {
        $delivery = NewsletterDelivery::with(['campaign', 'user'])->find($this->deliveryId);

        if (! $delivery || ! $delivery->campaign || ! $delivery->user) {
            return;
        }

        // Idempotency guard: never resend to a delivery already marked as sent
        if ($delivery->status === NewsletterDelivery::STATUS_SENT) {
            return;
        }

        // Skip if subscriber opted out before queued job executed
        if ($delivery->user->newsletter_unsubscribed_at !== null) {
            return;
        }

        $email = trim((string) $delivery->email);
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || str_ends_with(strtolower($email), '.local')) {
            $delivery->update([
                'status' => NewsletterDelivery::STATUS_FAILED,
                'error_message' => 'Alamat email subscriber tidak valid.',
            ]);
            $delivery->campaign->refreshCompletionStatus();

            return;
        }

        $campaign = $delivery->campaign;
        $articles = NewsletterCampaign::publishedArticlesForPeriod($campaign->period_start, $campaign->period_end);

        if ($articles->isEmpty()) {
            return;
        }

        $unsubscribeUrl = URL::signedRoute('newsletter.unsubscribe', [
            'user' => $delivery->user_id,
        ]);

        try {
            Mail::to($email)->send(new WeeklyNewsletterMail(
                articles: $articles,
                periodStart: $campaign->period_start,
                periodEnd: $campaign->period_end,
                unsubscribeUrl: $unsubscribeUrl,
                recipientName: $delivery->user->name ?: 'Pembaca Setia',
            ));

            $delivery->update([
                'status' => NewsletterDelivery::STATUS_SENT,
                'sent_at' => now(),
                'error_message' => null,
            ]);

            $campaign->refreshCompletionStatus();
        } catch (Throwable $e) {
            $delivery->update([
                'status' => NewsletterDelivery::STATUS_FAILED,
                'error_message' => Str::limit($e->getMessage(), 1000),
            ]);

            $campaign->refreshCompletionStatus();

            Log::warning('Weekly newsletter delivery failed', [
                'campaign_id' => $campaign->id,
                'delivery_id' => $delivery->id,
                'error' => $e->getMessage(),
            ]);

            throw $e;
        }
    }
}
