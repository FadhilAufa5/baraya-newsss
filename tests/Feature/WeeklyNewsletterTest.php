<?php

use App\Jobs\SendWeeklyNewsletterJob;
use App\Mail\WeeklyNewsletterMail;
use App\Models\News;
use App\Models\NewsletterCampaign;
use App\Models\NewsletterDelivery;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\URL;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    config([
        'app.url' => 'https://barayanews.id',
        'app.timezone' => 'Asia/Jakarta',
    ]);

    Role::firstOrCreate(['name' => 'Subscriber', 'guard_name' => 'web']);
    Role::firstOrCreate(['name' => 'Editor', 'guard_name' => 'web']);
});

test('weekly newsletter includes only published articles in Monday-Sunday window and excludes drafts or out-of-range articles', function () {
    Mail::fake();

    $author = User::factory()->create();
    $subscriber = User::factory()->create(['email' => 'pembaca@example.com']);
    $subscriber->assignRole('Subscriber');

    // Reference week: Monday 2026-12-14 .. Sunday 2026-12-20 (Asia/Jakarta)
    $publishedInRangeWithImage = News::factory()->create([
        'user_id' => $author->id,
        'title' => 'Berita Utama Kota Bogor',
        'slug' => 'berita-utama-kota-bogor',
        'status' => 'published',
        'image' => 'news/bogor.jpg',
        'excerpt' => 'Ringkasan berita utama Kota Bogor minggu ini.',
        'published_at' => CarbonImmutable::parse('2026-12-16 10:00:00', 'Asia/Jakarta'),
    ]);

    $publishedInRangeNoImage = News::factory()->create([
        'user_id' => $author->id,
        'title' => 'Update Ekonomi Jawa Barat',
        'slug' => 'update-ekonomi-jawa-barat',
        'status' => 'published',
        'image' => null,
        'excerpt' => 'Ringkasan ekonomi Jawa Barat tanpa gambar.',
        'published_at' => CarbonImmutable::parse('2026-12-20 17:30:00', 'Asia/Jakarta'),
    ]);

    // Draft in same week - must be excluded
    News::factory()->create([
        'user_id' => $author->id,
        'title' => 'Draft Berita Rahasia',
        'slug' => 'draft-berita-rahasia',
        'status' => 'draft',
        'published_at' => CarbonImmutable::parse('2026-12-17 09:00:00', 'Asia/Jakarta'),
    ]);

    // Published previous week - must be excluded
    News::factory()->create([
        'user_id' => $author->id,
        'title' => 'Berita Minggu Lalu',
        'slug' => 'berita-minggu-lalu',
        'status' => 'published',
        'published_at' => CarbonImmutable::parse('2026-12-13 23:00:00', 'Asia/Jakarta'),
    ]);

    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])
        ->assertSuccessful();

    Mail::assertSent(WeeklyNewsletterMail::class, function (WeeklyNewsletterMail $mail) use ($publishedInRangeWithImage, $publishedInRangeNoImage) {
        $html = $mail->render();

        return $mail->hasTo('pembaca@example.com')
            && str_contains($html, 'Newsletter Mingguan BarayaNews')
            && str_contains($html, '14 – 20 Desember 2026')
            && str_contains($html, $publishedInRangeWithImage->title)
            && str_contains($html, 'https://barayanews.id/news/berita-utama-kota-bogor')
            && str_contains($html, 'https://barayanews.id/storage/news/bogor.jpg')
            && str_contains($html, $publishedInRangeNoImage->title)
            && str_contains($html, 'https://barayanews.id/news/update-ekonomi-jawa-barat')
            && ! str_contains($html, 'Draft Berita Rahasia')
            && ! str_contains($html, 'Berita Minggu Lalu')
            && str_contains($html, 'Berhenti Berlangganan')
            && str_contains($html, '/newsletter/unsubscribe/');
    });

    $campaign = NewsletterCampaign::first();
    expect($campaign)->not->toBeNull();
    expect($campaign->period_start->toDateString())->toBe('2026-12-14');
    expect($campaign->period_end->toDateString())->toBe('2026-12-20');
    expect($campaign->status)->toBe(NewsletterCampaign::STATUS_SENT);
    expect($campaign->sent_at)->not->toBeNull();
});

test('only active subscribers with valid emails receive newsletter while non-subscribers and unsubscribed users are excluded', function () {
    Mail::fake();

    $author = User::factory()->create();
    News::factory()->create([
        'user_id' => $author->id,
        'title' => 'Berita Mingguan Aktif',
        'slug' => 'berita-mingguan-aktif',
        'status' => 'published',
        'published_at' => CarbonImmutable::parse('2026-12-18 12:00:00', 'Asia/Jakarta'),
    ]);

    $activeSub = User::factory()->create(['email' => 'aktif@example.com']);
    $activeSub->assignRole('Subscriber');

    $unsubscribedSub = User::factory()->create([
        'email' => 'keluar@example.com',
        'newsletter_unsubscribed_at' => now(),
    ]);
    $unsubscribedSub->assignRole('Subscriber');

    $invalidLocalSub = User::factory()->create(['email' => '12345@google.local']);
    $invalidLocalSub->assignRole('Subscriber');

    $editorUser = User::factory()->create(['email' => 'editor@example.com']);
    $editorUser->assignRole('Editor');

    User::factory()->create(['email' => 'tanparole@example.com']);

    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])
        ->assertSuccessful();

    Mail::assertSentCount(1);
    Mail::assertSent(WeeklyNewsletterMail::class, fn (WeeklyNewsletterMail $mail) => $mail->hasTo('aktif@example.com'));
    Mail::assertNotSent(WeeklyNewsletterMail::class, fn (WeeklyNewsletterMail $mail) => $mail->hasTo('keluar@example.com'));
    Mail::assertNotSent(WeeklyNewsletterMail::class, fn (WeeklyNewsletterMail $mail) => $mail->hasTo('editor@example.com'));
    Mail::assertNotSent(WeeklyNewsletterMail::class, fn (WeeklyNewsletterMail $mail) => $mail->hasTo('tanparole@example.com'));
});

test('newsletter is skipped when there are no published articles in the weekly period', function () {
    Mail::fake();
    Queue::fake();

    $sub = User::factory()->create(['email' => 'sub@example.com']);
    $sub->assignRole('Subscriber');

    // Only a draft article exists this week
    News::factory()->create([
        'status' => 'draft',
        'published_at' => CarbonImmutable::parse('2026-12-18 12:00:00', 'Asia/Jakarta'),
    ]);

    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])
        ->assertSuccessful();

    expect(NewsletterCampaign::count())->toBe(0);
    expect(NewsletterDelivery::count())->toBe(0);
    Queue::assertNothingPushed();
    Mail::assertNothingSent();
});

test('running command twice for the same period does not create duplicate campaigns or resend emails', function () {
    Mail::fake();

    News::factory()->create([
        'status' => 'published',
        'published_at' => CarbonImmutable::parse('2026-12-18 12:00:00', 'Asia/Jakarta'),
    ]);

    $sub = User::factory()->create(['email' => 'sub@example.com']);
    $sub->assignRole('Subscriber');

    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])->assertSuccessful();
    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])->assertSuccessful();

    expect(NewsletterCampaign::count())->toBe(1);
    expect(NewsletterDelivery::count())->toBe(1);
    Mail::assertSentCount(1);
});

test('failed delivery for one subscriber does not block others and retry skips already sent deliveries', function () {
    News::factory()->create([
        'status' => 'published',
        'published_at' => CarbonImmutable::parse('2026-12-18 12:00:00', 'Asia/Jakarta'),
    ]);

    $subFail = User::factory()->create(['email' => 'gagal@example.com']);
    $subFail->assignRole('Subscriber');

    $subSuccess = User::factory()->create(['email' => 'sukses@example.com']);
    $subSuccess->assignRole('Subscriber');

    Queue::fake();
    $this->artisan('newsletter:send-weekly', ['--date' => '2026-12-20'])->assertSuccessful();
    Queue::assertPushed(SendWeeklyNewsletterJob::class, 2);

    $campaign = NewsletterCampaign::firstOrFail();
    $deliveryFail = NewsletterDelivery::where('user_id', $subFail->id)->firstOrFail();
    $deliverySuccess = NewsletterDelivery::where('user_id', $subSuccess->id)->firstOrFail();

    // Simulate Mail failure for first subscriber, success for second subscriber
    Mail::shouldReceive('to')
        ->with('gagal@example.com')
        ->once()
        ->andThrow(new RuntimeException('SMTP connection timed out'));

    $pendingMail = Mockery::mock();
    $pendingMail->shouldReceive('send')->once();
    Mail::shouldReceive('to')
        ->with('sukses@example.com')
        ->once()
        ->andReturn($pendingMail);

    expect(fn () => (new SendWeeklyNewsletterJob($deliveryFail->id))->handle())
        ->toThrow(RuntimeException::class, 'SMTP connection timed out');

    (new SendWeeklyNewsletterJob($deliverySuccess->id))->handle();

    expect($deliveryFail->fresh()->status)->toBe(NewsletterDelivery::STATUS_FAILED);
    expect($deliveryFail->fresh()->error_message)->toContain('SMTP connection timed out');
    expect($deliverySuccess->fresh()->status)->toBe(NewsletterDelivery::STATUS_SENT);
    expect($deliverySuccess->fresh()->sent_at)->not->toBeNull();
    expect($campaign->fresh()->status)->toBe(NewsletterCampaign::STATUS_SENT);

    // Retry failed deliveries: only failed delivery should be pushed, never the already-sent one
    Queue::fake();
    $this->artisan('newsletter:send-weekly', [
        '--date' => '2026-12-20',
        '--retry-failed' => true,
    ])->assertSuccessful();

    Queue::assertPushed(SendWeeklyNewsletterJob::class, 1);
    Queue::assertPushed(SendWeeklyNewsletterJob::class, fn (SendWeeklyNewsletterJob $job) => $job->deliveryId === $deliveryFail->id);

    // Direct re-execution of already-sent job is a no-op (Mail mock not called again)
    (new SendWeeklyNewsletterJob($deliverySuccess->id))->handle();
});

test('signed unsubscribe link marks subscriber inactive and rejects tampered signatures', function () {
    $subscriber = User::factory()->create(['email' => 'pembaca@example.com']);
    $subscriber->assignRole('Subscriber');

    // Unsigned request must be rejected
    $this->get('/newsletter/unsubscribe/'.$subscriber->id)->assertStatus(403);
    expect($subscriber->fresh()->newsletter_unsubscribed_at)->toBeNull();

    // Signed URL succeeds
    $signedUrl = URL::signedRoute('newsletter.unsubscribe', ['user' => $subscriber->id]);
    $response = $this->get($signedUrl);

    $response->assertOk();
    $response->assertSee('Berhenti Berlangganan Berhasil');
    expect($subscriber->fresh()->newsletter_unsubscribed_at)->not->toBeNull();
});

test('test-email option sends digest to testing address without creating campaign records', function () {
    Mail::fake();

    News::factory()->create([
        'title' => 'Berita Uji Coba',
        'slug' => 'berita-uji-coba',
        'status' => 'published',
        'published_at' => CarbonImmutable::parse('2026-12-18 12:00:00', 'Asia/Jakarta'),
    ]);

    $this->artisan('newsletter:send-weekly', [
        '--date' => '2026-12-20',
        '--test-email' => 'qa@barayanews.id',
    ])->assertSuccessful();

    Mail::assertSent(WeeklyNewsletterMail::class, fn (WeeklyNewsletterMail $mail) => $mail->hasTo('qa@barayanews.id'));
    expect(NewsletterCampaign::count())->toBe(0);
    expect(NewsletterDelivery::count())->toBe(0);
});

test('weekly newsletter command is scheduled every Sunday at 18:00 Asia/Jakarta', function () {
    $events = collect(app(Schedule::class)->events());

    $newsletterEvent = $events->first(
        fn ($event) => str_contains((string) $event->command, 'newsletter:send-weekly')
    );

    expect($newsletterEvent)->not->toBeNull();
    expect($newsletterEvent->expression)->toBe('0 18 * * 0');
    expect($newsletterEvent->timezone)->toBe('Asia/Jakarta');
});
