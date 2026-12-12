<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('gmail_settings')) {
            Schema::create('gmail_settings', function (Blueprint $table) {
                $table->id();
                $table->string('email')->unique();
                $table->text('token');
                $table->timestamp('connected_at')->nullable();
                $table->timestamps();
            });
        }

        // Safely migrate existing central Gmail connection if previously stored in gmail_accounts
        if (Schema::hasTable('gmail_accounts')) {
            $centralEmail = strtolower(trim((string) config('services.google.gmail_central_email', 'barayanewsbogor@gmail.com')));

            $existing = DB::table('gmail_accounts')
                ->whereRaw('LOWER(email) = ?', [$centralEmail])
                ->orderByDesc('updated_at')
                ->first();

            if ($existing && !DB::table('gmail_settings')->whereRaw('LOWER(email) = ?', [$centralEmail])->exists()) {
                DB::table('gmail_settings')->insert([
                    'email' => $centralEmail,
                    'token' => $existing->token,
                    'connected_at' => $existing->updated_at ?? $existing->created_at ?? now(),
                    'created_at' => $existing->created_at ?? now(),
                    'updated_at' => $existing->updated_at ?? now(),
                ]);
            }

            Schema::dropIfExists('gmail_accounts');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('gmail_settings');
    }
};
