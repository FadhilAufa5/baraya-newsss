<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GmailMessageRead extends Model
{
    protected $fillable = [
        'gmail_email',
        'message_id',
        'was_gmail_unread',
        'read_by_user_id',
        'read_at',
    ];

    protected function casts(): array
    {
        return [
            'was_gmail_unread' => 'boolean',
            'read_at' => 'datetime',
        ];
    }

    public function readBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'read_by_user_id');
    }
}
