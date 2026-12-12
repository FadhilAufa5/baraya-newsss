<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GmailSetting extends Model
{
    protected $table = 'gmail_settings';

    protected $fillable = [
        'email',
        'token',
        'connected_at',
    ];

    protected $hidden = [
        'token',
    ];

    protected function casts(): array
    {
        return [
            'token' => 'encrypted:array',
            'connected_at' => 'datetime',
        ];
    }

    /**
     * Get the single allowed centralized Gmail address configured for BarayaNews.
     */
    public static function centralEmail(): string
    {
        return strtolower(trim((string) config('services.google.gmail_central_email', 'barayanewsbogor@gmail.com')));
    }

    /**
     * Get the active centralized Gmail connection record (strictly matching centralEmail).
     */
    public static function current(): ?self
    {
        $centralEmail = self::centralEmail();

        return static::query()
            ->whereRaw('LOWER(email) = ?', [$centralEmail])
            ->first();
    }
}
