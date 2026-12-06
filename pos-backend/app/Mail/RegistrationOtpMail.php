<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class RegistrationOtpMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $otp;
    public string $ownerName;
    public string $storeName;

    public function __construct(string $otp, string $ownerName, string $storeName)
    {
        $this->otp = $otp;
        $this->ownerName = $ownerName;
        $this->storeName = $storeName;
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Kode Verifikasi Toko: {$this->otp} - POS System",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.registration_otp',
        );
    }
}