<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Newsletter Mingguan BarayaNews</title>
    <style>
        body {
            margin: 0;
            padding: 0;
            background-color: #ffffff;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            color: #111827;
            -webkit-font-smoothing: antialiased;
        }
        table {
            border-collapse: collapse;
        }
        img {
            border: 0;
            outline: none;
            text-decoration: none;
        }
        @media only screen and (max-width: 620px) {
            .email-container {
                width: 100% !important;
            }
            .mobile-pad {
                padding-left: 16px !important;
                padding-right: 16px !important;
            }
            .hero-title {
                font-size: 20px !important;
            }
            .article-title {
                font-size: 16px !important;
            }
        }
    </style>
</head>
<body style="margin:0; padding:0; background-color:#f9fafb;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb;">
        <tr>
            <td align="center" style="padding:24px 12px;">
                <table role="presentation" class="email-container" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px; width:100%; background-color:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #e5e7eb;">
                    {{-- Header --}}
                    <tr>
                        <td class="mobile-pad" style="padding:28px 32px 20px 32px; border-bottom:1px solid #e5e7eb; background-color:#ffffff;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                                <tr>
                                    <td>
                                        <a href="{{ $siteUrl }}" style="text-decoration:none; color:#111827; font-size:14px; font-weight:800; letter-spacing:0.06em;">
                                            BARAYANEWS
                                        </a>
                                    </td>
                                    <td align="right" style="color:#6b7280; font-size:12px; font-weight:500;">
                                        Edisi Mingguan
                                    </td>
                                </tr>
                            </table>

                            <h1 class="hero-title" style="margin:16px 0 6px 0; font-size:22px; line-height:1.3; font-weight:700; color:#111827;">
                                Newsletter Mingguan BarayaNews
                            </h1>
                            <p style="margin:0; font-size:13px; line-height:1.5; color:#6b7280;">
                                Periode berita: <strong style="color:#111827;">{{ $periodLabel }}</strong> &bull; {{ count($items) }} berita pilihan
                            </p>
                        </td>
                    </tr>

                    {{-- Intro --}}
                    <tr>
                        <td class="mobile-pad" style="padding:20px 32px 8px 32px;">
                            <p style="margin:0; font-size:14px; line-height:1.6; color:#374151;">
                                Halo <strong>{{ $recipientName }}</strong>, berikut rangkuman berita terbaru yang telah kami publikasikan sepanjang minggu ini di BarayaNews.
                            </p>
                        </td>
                    </tr>

                    {{-- News List --}}
                    <tr>
                        <td class="mobile-pad" style="padding:8px 32px 20px 32px;">
                            @foreach ($items as $article)
                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="padding:18px 0; border-bottom:1px solid #e5e7eb;">
                                    @if (!empty($article['image']))
                                        <tr>
                                            <td style="padding-bottom:12px;">
                                                <a href="{{ $article['url'] }}" style="display:block; text-decoration:none;">
                                                    <img
                                                        src="{{ $article['image'] }}"
                                                        alt="{{ $article['title'] }}"
                                                        width="536"
                                                        style="display:block; width:100%; max-height:240px; object-fit:cover; border-radius:8px; background-color:#f3f4f6;"
                                                    >
                                                </a>
                                            </td>
                                        </tr>
                                    @endif

                                    <tr>
                                        <td style="padding:4px 0 16px 0;">
                                            <p style="margin:0 0 6px 0; font-size:11px; line-height:1.4; font-weight:600; text-transform:uppercase; letter-spacing:0.04em; color:#6b7280;">
                                                {{ $article['category'] }}
                                                @if (!empty($article['published_at']))
                                                    <span style="font-weight:400; text-transform:none; letter-spacing:0;">
                                                        &bull; {{ $article['published_at'] }}
                                                    </span>
                                                @endif
                                            </p>

                                            <h2 class="article-title" style="margin:0 0 8px 0; font-size:17px; line-height:1.35; font-weight:700; color:#111827;">
                                                <a href="{{ $article['url'] }}" style="color:#111827; text-decoration:none;">
                                                    {{ $article['title'] }}
                                                </a>
                                            </h2>

                                            @if (!empty($article['summary']))
                                                <p style="margin:0 0 12px 0; font-size:14px; line-height:1.6; color:#4b5563;">
                                                    {{ $article['summary'] }}
                                                </p>
                                            @endif

                                            <a
                                                href="{{ $article['url'] }}"
                                                style="display:inline-block; color:#111827; border:1px solid #d1d5db; background-color:#ffffff; font-size:13px; font-weight:600; text-decoration:none; padding:8px 14px; border-radius:6px;"
                                            >
                                                Baca Selengkapnya &rarr;
                                            </a>
                                        </td>
                                    </tr>
                                </table>
                            @endforeach
                        </td>
                    </tr>

                    {{-- Footer --}}
                    <tr>
                        <td class="mobile-pad" style="background-color:#f9fafb; border-top:1px solid #e5e7eb; padding:22px 32px; text-align:center;">
                            <p style="margin:0 0 6px 0; font-size:13px; font-weight:700; color:#111827;">
                                BarayaNews
                            </p>
                            <p style="margin:0 0 10px 0; font-size:12px; line-height:1.6; color:#6b7280;">
                                Email ini dikirim setiap hari Minggu pukul 18.00 WIB kepada subscriber BarayaNews.<br>
                                Kunjungi portal kami di <a href="{{ $siteUrl }}" style="color:#111827; text-decoration:underline;">barayanews.id</a>.
                            </p>
                            <p style="margin:0; font-size:12px; line-height:1.5; color:#6b7280;">
                                Tidak ingin menerima newsletter mingguan lagi?
                                <a href="{{ $unsubscribeUrl }}" style="color:#111827; font-weight:600; text-decoration:underline;">
                                    Berhenti Berlangganan
                                </a>
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
