<?php

use App\Exceptions\GmailReconnectRequiredException;
use App\Http\Controllers\GmailOAuthController;
use App\Models\GmailMessageRead;
use App\Models\GmailSetting;
use App\Models\User;
use App\Services\GmailService;
use App\Services\GoogleClientFactory;
use Google\Client as GoogleClient;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

beforeEach(function () {
    app(PermissionRegistrar::class)->forgetCachedPermissions();
    Permission::firstOrCreate(['name' => 'view email']);
    Permission::firstOrCreate(['name' => 'manage gmail']);
    Permission::firstOrCreate(['name' => 'view news']);

    $superAdmin = Role::firstOrCreate(['name' => 'Super Admin']);
    $superAdmin->givePermissionTo(['view email', 'manage gmail']);

    $editor = Role::firstOrCreate(['name' => 'Editor']);
    $editor->givePermissionTo(['view email']);

    $subscriber = Role::firstOrCreate(['name' => 'Subscriber']);
    $subscriber->givePermissionTo(['view news']);
});

test('guests cannot access gmail or email routes', function () {
    $this->get(route('email.index'))->assertRedirect(route('login'));
    $this->get(route('gmail.connect'))->assertRedirect(route('login'));
    $this->getJson(route('gmail.status'))->assertUnauthorized();
    $this->getJson(route('gmail.messages.index'))->assertUnauthorized();
    $this->getJson(route('gmail.messages.show', ['id' => '18c1a2b3c4d5e6f7']))->assertUnauthorized();
});

test('subscribers without email permissions are forbidden from email and gmail routes', function () {
    $subscriber = User::factory()->create();
    $subscriber->assignRole('Subscriber');

    $this->actingAs($subscriber)->get(route('email.index'))->assertForbidden();
    $this->actingAs($subscriber)->get(route('gmail.connect'))->assertForbidden();
    $this->actingAs($subscriber)->getJson(route('gmail.status'))->assertForbidden();
    $this->actingAs($subscriber)->getJson(route('gmail.messages.index'))->assertForbidden();
    $this->actingAs($subscriber)->getJson(route('gmail.messages.show', ['id' => '18c1a2b3c4d5e6f7']))->assertForbidden();
});

test('editor with view email can read status and messages but cannot initiate gmail oauth', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    // Cannot access OAuth connect
    $this->actingAs($editor)->get(route('gmail.connect'))->assertForbidden();

    // Can access status endpoint (even when not connected)
    $this->actingAs($editor)
        ->getJson(route('gmail.status'))
        ->assertOk()
        ->assertExactJson([
            'connected' => false,
            'email' => 'barayanewsbogor@gmail.com',
            'central_email' => 'barayanewsbogor@gmail.com',
            'connected_at' => null,
            'can_manage_gmail' => false,
        ]);
});

test('gmail setting token is encrypted in database and hidden from json', function () {
    $setting = GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => [
            'access_token' => 'secret-central-access-token',
            'refresh_token' => 'secret-central-refresh-token',
            'expires_in' => 3600,
            'created' => time(),
        ],
        'connected_at' => now(),
    ]);

    $rawRow = DB::table('gmail_settings')->where('id', $setting->id)->first();
    expect($rawRow->token)->not->toContain('secret-central-access-token');
    expect($rawRow->token)->not->toContain('secret-central-refresh-token');

    $serialized = $setting->toArray();
    expect($serialized)->not->toHaveKey('token');
    expect($setting->token['access_token'])->toBe('secret-central-access-token');
    expect($setting->token['refresh_token'])->toBe('secret-central-refresh-token');
});

test('administrator can initiate gmail connect with central login hint and readonly scope', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'http://localhost:8000/auth/google/callback',
        'services.google.gmail_central_email' => 'barayanewsbogor@gmail.com',
    ]);

    $admin = User::factory()->create();
    $admin->assignRole('Super Admin');

    $response = $this->actingAs($admin)->get(route('gmail.connect'));

    $response->assertRedirect();
    $location = $response->headers->get('Location');
    expect($location)->toContain('accounts.google.com');
    expect($location)->toContain('gmail.readonly');
    expect($location)->toContain('access_type=offline');
    expect($location)->toContain('login_hint=barayanewsbogor%40gmail.com');
    expect(session('gmail_oauth_state'))->not->toBeEmpty();
    expect(session('gmail_oauth_user_id'))->toBe($admin->id);
});

test('gmail oauth callback rejects invalid state csrf token', function () {
    $admin = User::factory()->create();
    $admin->assignRole('Super Admin');

    $response = $this->actingAs($admin)
        ->withSession([
            'gmail_oauth_state' => 'expected-valid-state',
            'gmail_oauth_user_id' => $admin->id,
        ])
        ->get('/auth/google/callback?state=tampered-state&code=fake-code');

    $response->assertRedirect(route('email.index'));
    $response->assertSessionHas('error');
    expect(GmailSetting::count())->toBe(0);
});

test('gmail oauth callback rejects non-central google account email', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'http://localhost:8000/auth/google/callback',
        'services.google.gmail_central_email' => 'barayanewsbogor@gmail.com',
    ]);

    $admin = User::factory()->create();
    $admin->assignRole('Super Admin');

    $mockHttp = new \GuzzleHttp\Client([
        'handler' => \GuzzleHttp\HandlerStack::create(
            new \GuzzleHttp\Handler\MockHandler([
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], json_encode([
                    'emailAddress' => 'personal.user@gmail.com',
                    'messagesTotal' => 10,
                    'threadsTotal' => 5,
                ])),
            ])
        ),
    ]);

    $stubClient = new class($mockHttp) extends GoogleClient {
        public function __construct(private \GuzzleHttp\Client $mockHttp)
        {
            parent::__construct();
            $this->setHttpClient($this->mockHttp);
        }

        public function fetchAccessTokenWithAuthCode($code, $codeVerifier = null)
        {
            return [
                'access_token' => 'personal-access-token',
                'refresh_token' => 'personal-refresh-token',
                'expires_in' => 3600,
                'created' => time(),
            ];
        }
    };

    $mockFactory = Mockery::mock(GoogleClientFactory::class);
    $mockFactory->shouldReceive('make')->once()->andReturn($stubClient);

    $this->app->instance(GoogleClientFactory::class, $mockFactory);

    $response = $this->actingAs($admin)
        ->withSession([
            'gmail_oauth_state' => 'valid-csrf-state',
            'gmail_oauth_user_id' => $admin->id,
        ])
        ->get('/auth/google/callback?state=valid-csrf-state&code=valid-auth-code');

    $response->assertRedirect(route('email.index'));
    $response->assertSessionHas('error', fn (string $msg) => str_contains($msg, 'Koneksi ditolak. Hanya akun Gmail pusat'));
    expect(GmailSetting::count())->toBe(0);
});

test('authorized editor can read shared central gmail inbox messages and details', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'central-token', 'refresh_token' => 'central-refresh', 'expires_in' => 3600, 'created' => time()],
        'connected_at' => now(),
    ]);

    $mockService = Mockery::mock(GmailService::class);
    $mockService->shouldReceive('listInboxMessages')
        ->once()
        ->withArgs(function (GmailSetting $setting, ?string $query, ?string $pageToken, int $maxResults) {
            return $setting->email === 'barayanewsbogor@gmail.com'
                && $query === 'bogor'
                && $pageToken === 'token-page-2'
                && $maxResults === 20;
        })
        ->andReturn([
            'messages' => [
                [
                    'id' => '18c1a2b3c4d5e6f7',
                    'thread_id' => '18c1a2b3c4d5e6f7',
                    'from_name' => 'Warga Bogor',
                    'from_email' => 'warga@example.com',
                    'from_raw' => 'Warga Bogor <warga@example.com>',
                    'subject' => 'Kiriman Berita Warga',
                    'snippet' => 'Informasi acara di Kota Bogor...',
                    'is_read' => false,
                    'is_starred' => false,
                    'date_short' => '10:30',
                    'date_full' => '12 Des 2026, 10:30',
                    'timestamp' => 1797046200,
                ],
            ],
            'next_page_token' => 'token-page-3',
            'result_size_estimate' => 42,
            'counts' => ['inbox' => 120, 'unread' => 8],
        ]);

    $this->app->instance(GmailService::class, $mockService);

    $this->actingAs($editor)
        ->getJson('/gmail/messages?q=bogor&pageToken=token-page-2')
        ->assertOk()
        ->assertJson([
            'connected' => true,
            'email' => 'barayanewsbogor@gmail.com',
            'central_email' => 'barayanewsbogor@gmail.com',
            'can_manage_gmail' => false,
            'next_page_token' => 'token-page-3',
            'counts' => ['inbox' => 120, 'unread' => 8],
        ]);
});

test('gmail message detail endpoint validates invalid message id', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'central-token', 'refresh_token' => 'central-refresh', 'expires_in' => 3600, 'created' => time()],
        'connected_at' => now(),
    ]);

    $this->actingAs($editor)
        ->getJson('/gmail/messages/bad!id')
        ->assertStatus(422);
});

test('gmail message detail endpoint returns detail from central mailbox', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'central-token', 'refresh_token' => 'central-refresh', 'expires_in' => 3600, 'created' => time()],
        'connected_at' => now(),
    ]);

    $mockService = Mockery::mock(GmailService::class);
    $mockService->shouldReceive('getMessageDetail')
        ->once()
        ->withArgs(fn (GmailSetting $setting, string $id) => $setting->email === 'barayanewsbogor@gmail.com' && $id === '18c1a2b3c4d5e6f7')
        ->andReturn([
            'id' => '18c1a2b3c4d5e6f7',
            'thread_id' => '18c1a2b3c4d5e6f7',
            'from_name' => 'Warga Bogor',
            'from_email' => 'warga@example.com',
            'from_raw' => 'Warga Bogor <warga@example.com>',
            'to' => 'barayanewsbogor@gmail.com',
            'cc' => '',
            'subject' => 'Rilis Pers Kota Bogor',
            'snippet' => 'Preview...',
            'is_read' => true,
            'is_starred' => false,
            'date_short' => '12 Des 2026',
            'date_full' => '12 Des 2026, 11:00',
            'body_html' => '<p>Halo <strong>BarayaNews</strong></p>',
            'body_text' => 'Halo BarayaNews',
        ]);

    $this->app->instance(GmailService::class, $mockService);

    $this->actingAs($editor)
        ->getJson('/gmail/messages/18c1a2b3c4d5e6f7')
        ->assertOk()
        ->assertJsonPath('message.subject', 'Rilis Pers Kota Bogor')
        ->assertJsonPath('message.body_html', '<p>Halo <strong>BarayaNews</strong></p>');
});

test('gmail messages endpoint handles revoked refresh token with reconnect flag', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'expired', 'refresh_token' => 'revoked', 'expires_in' => 3600, 'created' => time() - 7200],
        'connected_at' => now(),
    ]);

    $mockService = Mockery::mock(GmailService::class);
    $mockService->shouldReceive('listInboxMessages')
        ->once()
        ->andThrow(new GmailReconnectRequiredException());

    $this->app->instance(GmailService::class, $mockService);

    $this->actingAs($editor)
        ->getJson(route('gmail.messages.index'))
        ->assertStatus(401)
        ->assertJson([
            'connected' => false,
            'requires_reconnect' => true,
            'email' => 'barayanewsbogor@gmail.com',
            'can_manage_gmail' => false,
        ]);
});

test('google client factory refreshes expired central token and preserves existing refresh token', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'http://localhost:8000/auth/google/callback',
        'services.google.gmail_central_email' => 'barayanewsbogor@gmail.com',
    ]);

    $setting = GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => [
            'access_token' => 'old-access-token',
            'refresh_token' => 'persistent-central-refresh-token',
            'expires_in' => 3600,
            'created' => time() - 7200,
        ],
        'connected_at' => now(),
    ]);

    $mockGoogleClient = Mockery::mock(GoogleClient::class);
    $mockGoogleClient->shouldReceive('setAccessToken')->twice();
    $mockGoogleClient->shouldReceive('isAccessTokenExpired')->once()->andReturn(true);
    $mockGoogleClient->shouldReceive('fetchAccessTokenWithRefreshToken')
        ->once()
        ->with('persistent-central-refresh-token')
        ->andReturn([
            'access_token' => 'new-central-access-token',
            'expires_in' => 3600,
            'created' => time(),
        ]);

    $factory = new class($mockGoogleClient) extends GoogleClientFactory {
        public function __construct(private GoogleClient $stub) {}
        public function make(): GoogleClient { return $this->stub; }
    };

    $factory->makeForSetting($setting);

    $setting->refresh();
    expect($setting->token['access_token'])->toBe('new-central-access-token');
    expect($setting->token['refresh_token'])->toBe('persistent-central-refresh-token');
});

test('email page renders central mailbox status safely without exposing tokens', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => [
            'access_token' => 'never-expose-central-access',
            'refresh_token' => 'never-expose-central-refresh',
            'expires_in' => 3600,
            'created' => time(),
        ],
        'connected_at' => now(),
    ]);

    $response = $this->actingAs($editor)->get(route('email.index'));

    $response->assertOk();
    expect($response->getContent())->toContain('barayanewsbogor@gmail.com');
    expect($response->getContent())->not->toContain('never-expose-central-access');
    expect($response->getContent())->not->toContain('never-expose-central-refresh');
});

test('subscriber is forbidden from gmail image attachment endpoint', function () {
    $subscriber = User::factory()->create();
    $subscriber->assignRole('Subscriber');

    $this->actingAs($subscriber)
        ->get('/gmail/messages/18c1a2b3c4d5e6f7/attachments/ANGjdJ8123456789')
        ->assertForbidden();
});

test('authorized user can view and download image attachment from central gmail mailbox', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'central-token', 'refresh_token' => 'central-refresh', 'expires_in' => 3600, 'created' => time()],
        'connected_at' => now(),
    ]);

    // 1x1 transparent PNG binary
    $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=');

    $mockService = Mockery::mock(GmailService::class);
    $mockService->shouldReceive('getAttachment')
        ->once()
        ->withArgs(fn (GmailSetting $setting, string $msgId, string $attId) => $setting->email === 'barayanewsbogor@gmail.com'
            && $msgId === '18c1a2b3c4d5e6f7'
            && $attId === 'ANGjdJ8123456789')
        ->andReturn([
            'data' => $pngBytes,
            'size' => strlen($pngBytes),
        ]);

    $this->app->instance(GmailService::class, $mockService);

    $response = $this->actingAs($editor)
        ->get('/gmail/messages/18c1a2b3c4d5e6f7/attachments/ANGjdJ8123456789?download=1&filename=foto-berita.png');

    $response->assertOk();
    $response->assertHeader('Content-Type', 'image/png');
    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    expect($response->headers->get('Content-Disposition'))->toContain('attachment');
    expect($response->headers->get('Content-Disposition'))->toContain('foto-berita.png');
    expect($response->getContent())->toBe($pngBytes);
});

test('opening unread gmail message marks it read and decrements unread count idempotently', function () {
    $editor = User::factory()->create();
    $editor->assignRole('Editor');

    $setting = GmailSetting::create([
        'email' => 'barayanewsbogor@gmail.com',
        'token' => ['access_token' => 'central-token', 'refresh_token' => 'central-refresh', 'expires_in' => 3600, 'created' => time()],
        'connected_at' => now(),
    ]);

    $makeMessageJson = function (string $id, array $labelIds, string $subject) {
        return json_encode([
            'id' => $id,
            'threadId' => $id,
            'labelIds' => $labelIds,
            'snippet' => 'Ringkasan pesan...',
            'internalDate' => (string) (time() * 1000),
            'payload' => [
                'mimeType' => 'text/plain',
                'headers' => [
                    ['name' => 'From', 'value' => 'Pengirim <pengirim@example.com>'],
                    ['name' => 'To', 'value' => 'barayanewsbogor@gmail.com'],
                    ['name' => 'Subject', 'value' => $subject],
                    ['name' => 'Date', 'value' => 'Sat, 12 Dec 2026 10:00:00 +0700'],
                ],
                'body' => [
                    'data' => rtrim(strtr(base64_encode('Isi pesan email'), '+/', '-_'), '='),
                ],
            ],
        ]);
    };

    $mockHttp = new \GuzzleHttp\Client([
        'handler' => \GuzzleHttp\HandlerStack::create(
            new \GuzzleHttp\Handler\MockHandler([
                // 1st listInboxMessages: list + INBOX label + get unread msg + get already-read msg
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], json_encode([
                    'messages' => [
                        ['id' => 'msg_unread_123456', 'threadId' => 'msg_unread_123456'],
                        ['id' => 'msg_already_read1', 'threadId' => 'msg_already_read1'],
                    ],
                    'resultSizeEstimate' => 2,
                ])),
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], json_encode([
                    'id' => 'INBOX',
                    'messagesTotal' => 50,
                    'messagesUnread' => 10,
                ])),
                // Batch fails or fallback sequential gets
                new \GuzzleHttp\Psr7\Response(500, ['Content-Type' => 'application/json'], '{}'),
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_unread_123456', ['INBOX', 'UNREAD'], 'Pesan Baru')),
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_already_read1', ['INBOX'], 'Pesan Lama')),

                // 1st open detail on unread message
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_unread_123456', ['INBOX', 'UNREAD'], 'Pesan Baru')),

                // 2nd open detail on SAME unread message (idempotent)
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_unread_123456', ['INBOX', 'UNREAD'], 'Pesan Baru')),

                // Open detail on already-read message (must NOT decrement unread)
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_already_read1', ['INBOX'], 'Pesan Lama')),

                // 2nd listInboxMessages: Gmail still says messagesUnread=10, but app adjusts to 9 and marks msg_unread_123456 read
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], json_encode([
                    'messages' => [
                        ['id' => 'msg_unread_123456', 'threadId' => 'msg_unread_123456'],
                    ],
                    'resultSizeEstimate' => 1,
                ])),
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], json_encode([
                    'id' => 'INBOX',
                    'messagesTotal' => 50,
                    'messagesUnread' => 10,
                ])),
                new \GuzzleHttp\Psr7\Response(500, ['Content-Type' => 'application/json'], '{}'),
                new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/json'], $makeMessageJson('msg_unread_123456', ['INBOX', 'UNREAD'], 'Pesan Baru')),
            ])
        ),
    ]);

    $stubClient = new class($mockHttp) extends GoogleClient {
        public function __construct(private \GuzzleHttp\Client $mockHttp)
        {
            parent::__construct();
            $this->setHttpClient($this->mockHttp);
        }

        public function isAccessTokenExpired()
        {
            return false;
        }
    };

    $mockFactory = Mockery::mock(GoogleClientFactory::class);
    $mockFactory->shouldReceive('makeForSetting')->andReturn($stubClient);

    $service = new GmailService($mockFactory);

    // 1. Initial list: unread count is 10, msg_unread_123456 is unread
    $initialList = $service->listInboxMessages($setting);
    expect($initialList['counts']['unread'])->toBe(10);
    expect($initialList['messages'][0]['is_read'])->toBeFalse();
    expect($initialList['messages'][1]['is_read'])->toBeTrue();

    // 2. Open unread message
    $detail1 = $service->getMessageDetail($setting, 'msg_unread_123456', $editor->id);
    expect($detail1['is_read'])->toBeTrue();
    expect($detail1['newly_marked_read'])->toBeTrue();

    // 3. Re-open same message (idempotent) + open already-read message
    $detail2 = $service->getMessageDetail($setting, 'msg_unread_123456', $editor->id);
    expect($detail2['newly_marked_read'])->toBeFalse();
    $detailOld = $service->getMessageDetail($setting, 'msg_already_read1', $editor->id);
    expect($detailOld['newly_marked_read'])->toBeFalse();

    expect(GmailMessageRead::where('gmail_email', 'barayanewsbogor@gmail.com')->where('was_gmail_unread', true)->count())->toBe(1);

    // 4. Refresh list: unread count is decremented by 1 (10 -> 9), and clicked message shows as read
    $refreshedList = $service->listInboxMessages($setting);
    expect($refreshedList['counts']['unread'])->toBe(9);
    expect($refreshedList['messages'][0]['is_read'])->toBeTrue();
    expect($refreshedList['messages'][0]['read_in_app'])->toBeTrue();
});
