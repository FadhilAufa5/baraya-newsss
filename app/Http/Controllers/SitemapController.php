<?php

namespace App\Http\Controllers;

use App\Models\News;
use Illuminate\Http\Response;
use XMLWriter;

final class SitemapController extends Controller
{
    public function index(): Response
    {
        return $this->renderMap(false);
    }

    public function news(): Response
    {
        return $this->renderMap(true);
    }

    private function renderMap(bool $recent): Response
    {
        $base = 'https://barayanews.id';
        $at = now();
        $articles = News::published()->where('published_at', '<=', $at)
            ->where('slug', '<>', '')->select(['id', 'slug', 'title', 'published_at'])
            ->latest('published_at')->orderByDesc('id');
        $xml = new XMLWriter();
        $xml->openMemory();
        $xml->setIndent(true);
        $xml->setIndentString('  ');
        $xml->startDocument('1.0', 'UTF-8');
        $xml->startElement('urlset');
        $xml->writeAttribute('xmlns', 'http://www.sitemaps.org/schemas/sitemap/0.9');
        if ($recent) {
            $xml->writeAttribute('xmlns:news', 'http://www.google.com/schemas/sitemap-news/0.9');
            $articles->where('published_at', '>=', $at->copy()->subHours(48))
                ->where('title', '<>', '')->limit(1000);
        } else {
            foreach (['/', '/berita', '/videos', '/redaksi', '/kontak', '/pedoman-media-siber', '/kebijakan-privasi', '/syarat-karya-tulis'] as $path) {
                $xml->startElement('url');
                $xml->writeElement('loc', $base.$path);
                $xml->endElement();
            }
        }

        // View counts also change updated_at, so it is not an editorial lastmod.
        foreach ($articles->cursor() as $article) {
            $xml->startElement('url');
            $xml->writeElement('loc', $base.'/news/'.rawurlencode($article->slug));
            if ($recent) {
                $xml->startElement('news:news');
                $xml->startElement('news:publication');
                $xml->writeElement('news:name', 'Baraya News');
                $xml->writeElement('news:language', 'id');
                $xml->endElement();
                $xml->writeElement('news:publication_date', $article->published_at->toIso8601String());
                $xml->writeElement('news:title', preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', trim($article->title)));
                $xml->endElement();
            }
            $xml->endElement();
        }
        $xml->endElement();
        $xml->endDocument();

        return response($xml->outputMemory(), 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }
}
