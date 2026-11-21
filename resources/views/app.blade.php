<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" @class(['dark' => ($appearance ?? 'system') == 'dark'])>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">

        {{-- Inline script to detect system dark mode preference and apply it immediately --}}
        <script>
            (function() {
                const appearance = '{{ $appearance ?? "system" }}';

                if (appearance === 'system') {
                    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

                    if (prefersDark) {
                        document.documentElement.classList.add('dark');
                    }
                }
            })();
        </script>

        {{-- Inline style to set the HTML background color based on our theme in app.css --}}
        <style>
            html {
                background-color: oklch(1 0 0);
            }

            html.dark {
                background-color: oklch(0.145 0 0);
            }
        </style>

        <link rel="icon" type="image/png" href="/logoB.png">
        <link rel="apple-touch-icon" href="/logoB.png">

        {{-- ═══════════════════════════════════════════════════════════════════
             Open Graph / Twitter Card Meta Tags (Server-Side)
             Dibaca oleh bot crawler WhatsApp, Telegram, Facebook, Twitter dll
             sebelum JavaScript dijalankan.
        ═══════════════════════════════════════════════════════════════════ --}}
        @php
            $ogMeta  = $page['props']['og_meta'] ?? null;
            $appName = config('app.name', 'Baraya News');
            $appUrl  = config('app.url', '');

            if ($ogMeta) {
                $ogTitle       = $ogMeta['title'] ?? $appName;
                $ogDescription = $ogMeta['description'] ?? '';
                $ogImage       = $ogMeta['image'] ?? '';
                $ogUrl         = $ogMeta['url'] ?? $appUrl;
                $ogType        = $ogMeta['type'] ?? 'article';
                $ogSiteName    = $ogMeta['site_name'] ?? $appName;
                $ogAuthor      = $ogMeta['author'] ?? '';
                $ogPublished   = $ogMeta['published_at'] ?? '';
                $ogCategory    = $ogMeta['category'] ?? '';
            } else {
                $ogTitle       = $appName;
                $ogDescription = '';
                $ogImage       = $appUrl . '/logoB.png';
                $ogUrl         = $appUrl . request()->getPathInfo();
                $ogType        = 'website';
                $ogSiteName    = $appName;
                $ogAuthor      = '';
                $ogPublished   = '';
                $ogCategory    = '';
            }
        @endphp

        {{-- Primary Meta --}}
        <meta name="description" content="{{ $ogDescription }}">
        @if($ogAuthor)<meta name="author" content="{{ $ogAuthor }}">@endif

        {{-- Open Graph (Facebook, WhatsApp, Telegram, LinkedIn) --}}
        <meta property="og:type"        content="{{ $ogType }}">
        <meta property="og:site_name"   content="{{ $ogSiteName }}">
        <meta property="og:title"       content="{{ $ogTitle }}">
        <meta property="og:description" content="{{ $ogDescription }}">
        <meta property="og:url"         content="{{ $ogUrl }}">
        @if($ogImage)
        <meta property="og:image"              content="{{ $ogImage }}">
        <meta property="og:image:width"        content="1200">
        <meta property="og:image:height"       content="630">
        <meta property="og:image:alt"          content="{{ $ogTitle }}">
        @endif
        @if($ogType === 'article')
        @if($ogAuthor)   <meta property="article:author"         content="{{ $ogAuthor }}">@endif
        @if($ogPublished)<meta property="article:published_time" content="{{ $ogPublished }}">@endif
        @if($ogCategory) <meta property="article:section"        content="{{ $ogCategory }}">@endif
        @endif

        {{-- Twitter Card --}}
        <meta name="twitter:card"        content="summary_large_image">
        <meta name="twitter:title"       content="{{ $ogTitle }}">
        <meta name="twitter:description" content="{{ $ogDescription }}">
        @if($ogImage)
        <meta name="twitter:image"       content="{{ $ogImage }}">
        <meta name="twitter:image:alt"   content="{{ $ogTitle }}">
        @endif

        {{-- Canonical URL --}}
        <link rel="canonical" href="{{ $ogUrl }}">

        @fonts

        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        <x-inertia::head>
            <title>{{ $ogTitle !== $appName ? $ogTitle . ' – ' . $appName : $appName }}</title>
        </x-inertia::head>
    </head>
    <body class="font-sans antialiased">
        <x-inertia::app />
    </body>
</html>
