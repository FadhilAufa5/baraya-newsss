<?php

namespace App\Mail;

use App\Models\News;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Mail\Mailables\Headers;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

class WeeklyNewsletterMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $periodLabel;

    public string $siteUrl;

    public string $logoUrl;

    /**
     * @var array<int, array<string, string|null>>
     */
    public array $items;

    /**
     * @param  Collection<int, News>  $articles
     */
    public function __construct(
        Collection $articles,
        CarbonInterface $periodStart,
        CarbonInterface $periodEnd,
        public string $unsubscribeUrl,
        public string $recipientName = 'Pembaca Setia',
    ) {
        $this->periodLabel = $this->formatPeriodLabel($periodStart, $periodEnd);
        $configuredUrl = trim((string) config('app.url', 'https://barayanews.id'));
        $this->siteUrl = rtrim($configuredUrl !== '' ? $configuredUrl : 'https://barayanews.id', '/');
        $this->logoUrl = $this->siteUrl.'/logobaraya.png';
        $this->items = $articles->map(fn (News $article): array => $this->mapArticle($article))->values()->all();
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Newsletter Mingguan BarayaNews ({$this->periodLabel})",
        );
    }

    public function headers(): Headers
    {
        return new Headers(
            text: [
                'List-Unsubscribe' => "<{$this->unsubscribeUrl}>",
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.weekly-newsletter',
            with: [
                'items' => $this->items,
                'periodLabel' => $this->periodLabel,
                'recipientName' => $this->recipientName,
                'unsubscribeUrl' => $this->unsubscribeUrl,
                'siteUrl' => $this->siteUrl,
                'logoUrl' => $this->logoUrl,
            ],
        );
    }

    /**
     * @return array<string, string|null>
     */
    private function mapArticle(News $article): array
    {
        $rawSummary = trim((string) ($article->excerpt ?: $article->meta_description ?: strip_tags((string) $article->content)));
        $summary = Str::limit(preg_replace('/\s+/', ' ', $rawSummary) ?? '', 180);

        $publishedLabel = $article->published_at
            ? CarbonImmutable::parse($article->published_at)
                ->timezone(config('app.timezone', 'Asia/Jakarta'))
                ->locale('id')
                ->translatedFormat('d M Y, H:i').' WIB'
            : '';

        return [
            'title' => $article->title,
            'category' => $article->category ?: 'Berita',
            'url' => $this->siteUrl.'/news/'.$article->slug,
            'image' => $this->resolveImageUrl($article->image),
            'summary' => $summary,
            'published_at' => $publishedLabel,
            'author' => $article->author ?: 'Redaksi BarayaNews',
        ];
    }

    private function resolveImageUrl(?string $image): ?string
    {
        $image = trim((string) $image);
        if ($image === '') {
            return null;
        }

        if (str_starts_with($image, 'http://') || str_starts_with($image, 'https://')) {
            return $image;
        }

        if (str_starts_with($image, '/')) {
            return $this->siteUrl.$image;
        }

        return $this->siteUrl.'/storage/'.ltrim($image, '/');
    }

    private function formatPeriodLabel(CarbonInterface $start, CarbonInterface $end): string
    {
        $s = $start->copy()->locale('id');
        $e = $end->copy()->locale('id');

        if ($s->year === $e->year && $s->month === $e->month) {
            return $s->format('d').' – '.$e->translatedFormat('d F Y');
        }

        if ($s->year === $e->year) {
            return $s->translatedFormat('d F').' – '.$e->translatedFormat('d F Y');
        }

        return $s->translatedFormat('d F Y').' – '.$e->translatedFormat('d F Y');
    }
}
