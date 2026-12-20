<?php

use App\Models\Comment;
use App\Models\News;
use App\Models\SocialAccount;
use App\Models\User;
use Laravel\Socialite\Contracts\Provider;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;

test('google oauth login creates subscriber with long tokens and redirects back to article comments', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'https://barayanews.co.id/auth/google/callback',
    ]);

    $longAccessToken = str_repeat('ya29.a0AbVbFe_long_google_token_', 20); // > 500 chars
    $longRefreshToken = str_repeat('1//0g_long_refresh_token_', 15);
    $longAvatarUrl = 'https://lh3.googleusercontent.com/a/' . str_repeat('A', 280);

    $socialiteUser = new SocialiteUser();
    $socialiteUser->id = 'google-uid-12345';
    $socialiteUser->name = 'Pembaca Setia';
    $socialiteUser->email = 'Pembaca@Gmail.com';
    $socialiteUser->avatar = $longAvatarUrl;
    $socialiteUser->token = $longAccessToken;
    $socialiteUser->refreshToken = $longRefreshToken;

    $providerMock = Mockery::mock(Provider::class);
    $providerMock->shouldReceive('redirectUrl')->withAnyArgs()->andReturnSelf();
    $providerMock->shouldReceive('user')->once()->andReturn($socialiteUser);

    Socialite::shouldReceive('driver')->with('google')->andReturn($providerMock);

    $response = $this->withSession(['oauth_return_to' => '/news/berita-kota-bogor#comments'])
        ->get('/auth/google/callback?code=fake-code&state=fake-state');

    $response->assertRedirect('/news/berita-kota-bogor#comments');
    $this->assertAuthenticated();

    $user = User::where('email', 'pembaca@gmail.com')->first();
    expect($user)->not->toBeNull();
    expect($user->email_verified_at)->not->toBeNull();
    expect($user->hasRole('Subscriber'))->toBeTrue();

    $account = SocialAccount::where('user_id', $user->id)->first();
    expect($account)->not->toBeNull();
    expect($account->token)->toBe($longAccessToken);
    expect($account->refresh_token)->toBe($longRefreshToken);
    expect($account->toArray())->not->toHaveKey('token');
    expect($account->toArray())->not->toHaveKey('refresh_token');
});

test('google oauth callback handles exceptions gracefully without 500 error', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'https://barayanews.co.id/auth/google/callback',
    ]);

    $providerMock = Mockery::mock(Provider::class);
    $providerMock->shouldReceive('redirectUrl')->withAnyArgs()->andReturnSelf();
    $providerMock->shouldReceive('user')->once()->andThrow(new RuntimeException('Invalid state from Google'));

    Socialite::shouldReceive('driver')->with('google')->andReturn($providerMock);

    $response = $this->withSession(['oauth_return_to' => '/news/berita-kota-bogor#comments'])
        ->get('/auth/google/callback?code=bad-code');

    $response->assertRedirect('/news/berita-kota-bogor#comments');
    $response->assertSessionHas('error');
    $this->assertGuest();
});

test('oauth redirect rejects external redirect_to to prevent open redirect', function () {
    config([
        'services.google.client_id' => 'test-client-id',
        'services.google.client_secret' => 'test-client-secret',
        'services.google.redirect' => 'http://localhost:8000/auth/google/callback',
    ]);

    $providerMock = Mockery::mock(Provider::class);
    $providerMock->shouldReceive('redirectUrl')->withAnyArgs()->andReturnSelf();
    $providerMock->shouldReceive('redirect')->once()->andReturn(redirect('https://accounts.google.com/o/oauth2/auth'));

    Socialite::shouldReceive('driver')->with('google')->andReturn($providerMock);

    $this->get('/auth/google/redirect?redirect_to=https://evil.example/phish')->assertRedirect();
    expect(session('oauth_return_to'))->toBeNull();
});

test('unverified authenticated user logging in via email can post comment and return to article', function () {
    $user = User::factory()->unverified()->create([
        'password' => 'password123',
    ]);
    $author = User::factory()->create();

    $news = News::factory()->create([
        'user_id' => $author->id,
        'status' => 'published',
        'slug' => 'artikel-uji-komentar',
    ]);

    // Opening login page with ?redirect=/news/... sets intended URL
    $this->get('/login?redirect=' . urlencode('/news/artikel-uji-komentar#comments'))->assertOk();

    $loginResponse = $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password123',
    ]);

    $this->assertAuthenticatedAs($user);
    $loginResponse->assertRedirect('/news/artikel-uji-komentar#comments');

    // Posting comment works cleanly even if email_verified_at is null
    $commentResponse = $this->actingAs($user)
        ->from('/news/artikel-uji-komentar')
        ->post(route('news.comments.store', $news), [
            'body' => '  Komentar pembaca sangat bermanfaat!  ',
        ]);

    $commentResponse->assertRedirect('/news/artikel-uji-komentar');

    $comment = Comment::where('news_id', $news->id)->first();
    expect($comment)->not->toBeNull();
    expect($comment->user_id)->toBe($user->id);
    expect($comment->body)->toBe('Komentar pembaca sangat bermanfaat!');
});

test('whitespace only comment is rejected with validation error instead of 500', function () {
    $user = User::factory()->create();
    $news = News::factory()->create([
        'user_id' => $user->id,
        'status' => 'published',
    ]);

    $this->actingAs($user)
        ->from('/news/' . $news->slug)
        ->post(route('news.comments.store', $news), ['body' => '     '])
        ->assertSessionHasErrors('body');

    expect(Comment::count())->toBe(0);
});
