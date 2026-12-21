<?php

namespace App\Console\Commands;

use App\Jobs\SendWeeklyNewsletterJob;
use App\Mail\WeeklyNewsletterMail;
use App\Models\NewsletterCampaign;
use App\Models\NewsletterDelivery;
use App\Models\User;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Throwable;

class SendWeeklyNewsletterCommand extends Command
{
    protected $signature = 'newsletter:send-weekly
                            {--date= : Tanggal referensi (Y-m-d) untuk menentukan periode Senin-Minggu}
                            {--test-email= : Kirim email uji coba ke satu alamat email tanpa membuat campaign}
                            {--retry-failed : Kirim ulang hanya delivery yang berstatus failed pada campaign periode ini}';

    protected $description = 'Kumpulkan berita published minggu ini (Senin-Minggu) dan kirim newsletter mingguan ke subscriber aktif';

    public function handle(): int
    {
        $timezone = 'Asia/Jakarta';

        try {
            $referenceDate = $this->option('date')
                ? CarbonImmutable::parse((string) $this->option('date'), $timezone)
                : CarbonImmutable::now($timezone);
        } catch (Throwable) {
            $this->error('Format tanggal pada --date tidak valid. Gunakan format Y-m-d.');

            return self::FAILURE;
        }

        $periodStart = $referenceDate->startOfWeek(CarbonInterface::MONDAY)->startOfDay();
        $periodEnd = $periodStart->addDays(6)->endOfDay();

        $articles = NewsletterCampaign::publishedArticlesForPeriod($periodStart, $periodEnd);

        if ($articles->isEmpty()) {
            $this->info("Tidak ada berita berstatus published pada periode {$periodStart->toDateString()} s/d {$periodEnd->toDateString()}. Pengiriman dilewati.");

            return self::SUCCESS;
        }

        $testEmail = trim((string) ($this->option('test-email') ?? ''));
        if ($testEmail !== '') {
            return $this->sendTestEmail($testEmail, $articles, $periodStart, $periodEnd);
        }

        $existingCampaign = NewsletterCampaign::query()
            ->whereDate('period_start', $periodStart->toDateString())
            ->whereDate('period_end', $periodEnd->toDateString())
            ->first();

        if ($existingCampaign) {
            if (! $this->option('retry-failed')) {
                $this->info("Campaign newsletter periode {$periodStart->toDateString()} s/d {$periodEnd->toDateString()} sudah ada (ID #{$existingCampaign->id}). Tidak ada campaign duplikat yang dibuat.");

                return self::SUCCESS;
            }

            return $this->retryFailedDeliveries($existingCampaign);
        }

        $subscribers = User::query()
            ->activeNewsletterSubscribers()
            ->get(['id', 'name', 'email', 'newsletter_unsubscribed_at'])
            ->filter(fn (User $user): bool => $this->isValidEmail($user->email))
            ->values();

        if ($subscribers->isEmpty()) {
            $this->info('Tidak ada subscriber aktif dengan alamat email valid. Pengiriman dilewati.');

            return self::SUCCESS;
        }

        $campaign = DB::transaction(function () use ($periodStart, $periodEnd, $subscribers): NewsletterCampaign {
            $campaign = NewsletterCampaign::create([
                'period_start' => $periodStart->toDateString(),
                'period_end' => $periodEnd->toDateString(),
                'status' => NewsletterCampaign::STATUS_PROCESSING,
            ]);

            foreach ($subscribers as $subscriber) {
                NewsletterDelivery::firstOrCreate(
                    [
                        'campaign_id' => $campaign->id,
                        'user_id' => $subscriber->id,
                    ],
                    [
                        'email' => trim((string) $subscriber->email),
                        'status' => NewsletterDelivery::STATUS_PENDING,
                    ],
                );
            }

            return $campaign;
        });

        $deliveries = $campaign->deliveries()
            ->where('status', NewsletterDelivery::STATUS_PENDING)
            ->get(['id']);

        $this->dispatchDeliveries($deliveries);

        $this->info("Campaign newsletter #{$campaign->id} dibuat untuk {$deliveries->count()} subscriber ({$periodStart->toDateString()} s/d {$periodEnd->toDateString()}).");

        return self::SUCCESS;
    }

    private function sendTestEmail($testEmail, $articles, CarbonInterface $periodStart, CarbonInterface $periodEnd): int
    {
        if (! $this->isValidEmail($testEmail)) {
            $this->error('Alamat --test-email tidak valid.');

            return self::FAILURE;
        }

        $testUser = User::where('email', $testEmail)->first();
        $unsubscribeUrl = $testUser
            ? URL::signedRoute('newsletter.unsubscribe', ['user' => $testUser->id])
            : rtrim((string) config('app.url', 'https://barayanews.id'), '/');

        Mail::to($testEmail)->send(new WeeklyNewsletterMail(
            articles: $articles,
            periodStart: $periodStart,
            periodEnd: $periodEnd,
            unsubscribeUrl: $unsubscribeUrl,
            recipientName: $testUser?->name ?: 'Tim Penguji BarayaNews',
        ));

        $this->info("Email uji coba berhasil dikirim ke {$testEmail} ({$articles->count()} berita).");

        return self::SUCCESS;
    }

    private function retryFailedDeliveries(NewsletterCampaign $campaign): int
    {
        $failedDeliveries = $campaign->deliveries()
            ->with('user')
            ->where('status', NewsletterDelivery::STATUS_FAILED)
            ->get()
            ->filter(function (NewsletterDelivery $delivery): bool {
                $user = $delivery->user;

                return $user !== null
                    && $user->newsletter_unsubscribed_at === null
                    && $this->isValidEmail($delivery->email);
            })
            ->values();

        if ($failedDeliveries->isEmpty()) {
            $this->info("Tidak ada delivery berstatus failed untuk dikirim ulang pada campaign #{$campaign->id}.");

            return self::SUCCESS;
        }

        $campaign->update(['status' => NewsletterCampaign::STATUS_PROCESSING]);

        NewsletterDelivery::whereIn('id', $failedDeliveries->pluck('id'))
            ->update([
                'status' => NewsletterDelivery::STATUS_PENDING,
                'error_message' => null,
            ]);

        $this->dispatchDeliveries($failedDeliveries);

        $this->info("Mengirim ulang {$failedDeliveries->count()} delivery gagal pada campaign #{$campaign->id}.");

        return self::SUCCESS;
    }

    private function dispatchDeliveries($deliveries): void
    {
        foreach ($deliveries as $delivery) {
            try {
                SendWeeklyNewsletterJob::dispatch($delivery->id);
            } catch (Throwable $e) {
                Log::warning('Failed dispatching weekly newsletter job', [
                    'delivery_id' => $delivery->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }

    private function isValidEmail(?string $email): bool
    {
        $email = trim((string) $email);

        return $email !== ''
            && filter_var($email, FILTER_VALIDATE_EMAIL) !== false
            && ! str_ends_with(strtolower($email), '.local');
    }
}
