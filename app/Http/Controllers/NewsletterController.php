<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Response;

class NewsletterController extends Controller
{
    /**
     * Unsubscribe a subscriber from the Weekly Newsletter Digest via signed URL.
     */
    public function unsubscribe(User $user): Response
    {
        if ($user->newsletter_unsubscribed_at === null) {
            $user->forceFill(['newsletter_unsubscribed_at' => now()])->save();
        }

        return response()->view('emails.newsletter-unsubscribed', [
            'user' => $user,
        ]);
    }
}
