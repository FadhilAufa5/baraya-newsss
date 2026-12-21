<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class NewsletterCampaign extends Model
{
    use HasFactory;

    public const STATUS_PENDING = 'pending';

    public const STATUS_PROCESSING = 'processing';

    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    protected $fillable = [
        'period_start',
        'period_end',
        'status',
        'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'period_start' => 'date',
            'period_end' => 'date',
            'sent_at' => 'datetime',
        ];
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(NewsletterDelivery::class, 'campaign_id');
    }

    /**
     * Fetch published news articles within the given Monday-Sunday period.
     *
     * @return Collection<int, News>
     */
    public static function publishedArticlesForPeriod(CarbonInterface $periodStart, CarbonInterface $periodEnd): Collection
    {
        $tz = config('app.timezone', 'Asia/Jakarta');
        $start = $periodStart->copy()->timezone($tz)->startOfDay();
        $end = $periodEnd->copy()->timezone($tz)->endOfDay();

        return News::query()
            ->published()
            ->whereNotNull('published_at')
            ->whereBetween('published_at', [$start, $end])
            ->orderByDesc('published_at')
            ->get([
                'id',
                'title',
                'slug',
                'category',
                'author',
                'excerpt',
                'content',
                'image',
                'meta_description',
                'published_at',
            ]);
    }

    /**
     * Synchronize the campaign summary status based on its delivery records.
     */
    public function refreshCompletionStatus(): void
    {
        $hasPending = $this->deliveries()
            ->where('status', NewsletterDelivery::STATUS_PENDING)
            ->exists();

        if ($hasPending) {
            return;
        }

        $hasSent = $this->deliveries()
            ->where('status', NewsletterDelivery::STATUS_SENT)
            ->exists();

        $this->update([
            'status' => $hasSent ? self::STATUS_SENT : self::STATUS_FAILED,
            'sent_at' => $hasSent ? ($this->sent_at ?? now()) : null,
        ]);
    }
}
