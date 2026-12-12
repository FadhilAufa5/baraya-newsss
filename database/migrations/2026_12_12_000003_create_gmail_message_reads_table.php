<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gmail_message_reads', function (Blueprint $table) {
            $table->id();
            $table->string('gmail_email');
            $table->string('message_id', 128);
            $table->boolean('was_gmail_unread')->default(true);
            $table->foreignId('read_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('read_at');
            $table->timestamps();

            $table->unique(['gmail_email', 'message_id']);
            $table->index(['gmail_email', 'was_gmail_unread']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gmail_message_reads');
    }
};
