<?php

namespace App\Exceptions;

use RuntimeException;

class GmailReconnectRequiredException extends RuntimeException
{
    public function __construct(string $message = 'Sesi koneksi Gmail berakhir atau dicabut. Silakan hubungkan ulang akun Gmail Anda.')
    {
        parent::__construct($message);
    }
}
