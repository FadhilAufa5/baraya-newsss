<?php

namespace App\Http\Controllers;

use App\Http\Requests\NewsStoreRequest;
use App\Http\Requests\NewsUpdateRequest;
use App\Models\Ad;
use App\Models\News;
use App\Services\NewsService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;

class NewsController extends Controller
{
    const CATEGORIES = [
        'Kota Bogor',
        'Jawa Barat',
        'Nasional',
        'Internasional',
        'Politik',
        'Ekonomi',
        'Olahraga',
        'Teknologi',
        'Hiburan',
        'Lifestyle',
        'Otomotif',
        'Kesehatan',
        'Pendidikan',
        'Budaya',
        'Lingkungan',
        'Hukum',
        'Wisata',
        'Umum',
    ];

    /**
     * Dapatkan daftar kategori yang diurutkan berdasarkan frekuensi penggunaan (terbanyak di atas).
     */
    public static function getCategoriesSortedByUsage(): array
    {
        $counts = News::query()
            ->selectRaw('category, count(*) as total')
            ->whereNotNull('category')
            ->where('category', '!=', '')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        $categories = self::CATEGORIES;

        // Tambahkan kategori lain dari DB jika ada yang belum terdaftar di CATEGORIES
        foreach (array_keys($counts) as $cat) {
            $catTrimmed = trim((string) $cat);
            if ($catTrimmed !== '' && !in_array($catTrimmed, $categories, true)) {
                $categories[] = $catTrimmed;
            }
        }

        $originalOrder = array_flip($categories);

        // Sort: kategori yang paling sering digunakan (jumlah artikel terbanyak) di paling atas
        usort($categories, function ($a, $b) use ($counts, $originalOrder) {
            $countA = $counts[$a] ?? 0;
            $countB = $counts[$b] ?? 0;
            if ($countA !== $countB) {
                return $countB <=> $countA; // Terbanyak di paling atas
            }
            return ($originalOrder[$a] ?? 999) <=> ($originalOrder[$b] ?? 999);
        });

        return $categories;
    }

    public function __construct(
        private readonly NewsService $newsService,
    ) {
    }

    public function publicIndex(Request $request)
    {
        $query = News::published()->with('user');

        if ($request->filled('search')) {
            $search = trim($request->search);
            $query->where(function ($q) use ($search) {
                $q->where('title', 'like', "%{$search}%")
                    ->orWhere('author', 'like', "%{$search}%")
                    ->orWhere('excerpt', 'like', "%{$search}%")
                    ->orWhere('content', 'like', "%{$search}%");
            });
        }

        if ($request->filled('category') && $request->category !== 'all' && $request->category !== 'Semua' && $request->category !== 'Indeks') {
            $query->where('category', $request->category);
        }

        if ($request->filled('tag')) {
            $tag = trim($request->tag);
            $query->whereJsonContains('tags', $tag);
        }

        if ($request->filled('date')) {
            $date = $request->date;
            if ($date === 'today' || $date === 'hari-ini') {
                $query->whereDate('published_at', today());
            } elseif ($date === 'week' || $date === 'minggu-ini') {
                $query->where('published_at', '>=', now()->subDays(7));
            } elseif ($date === 'month' || $date === 'bulan-ini') {
                $query->where('published_at', '>=', now()->subDays(30));
            } elseif (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
                $query->whereDate('published_at', $date);
            }
        }

        $sort = $request->input('sort', 'terbaru');
        if ($sort === 'terpopuler') {
            $query->orderByDesc('views')->latest('published_at');
        } elseif ($sort === 'terlama') {
            $query->oldest('published_at');
        } else {
            $query->latest('published_at');
        }

        $news = $query->paginate(12)->withQueryString();

        $beritaTerpopuler = News::published()
            ->orderByDesc('views')
            ->limit(5)
            ->get(['id', 'title', 'slug', 'category', 'image', 'published_at', 'views']);

        $trendingItems = News::published()
            ->orderByDesc('views')
            ->limit(5)
            ->pluck('title')
            ->all();

        $ads = Ad::active()
            ->orderBy('sort_order')
            ->get();

        $allTags = News::published()
            ->whereNotNull('tags')
            ->pluck('tags')
            ->flatten()
            ->filter()
            ->countBy()
            ->sortDesc()
            ->take(12)
            ->keys()
            ->values()
            ->all();

        $categoryCounts = News::published()
            ->selectRaw('category, count(*) as total')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        return Inertia::render('news/public-index', [
            'news' => $news,
            'filters' => [
                'search' => $request->input('search'),
                'category' => $request->input('category'),
                'sort' => $request->input('sort', 'terbaru'),
                'date' => $request->input('date'),
                'tag' => $request->input('tag'),
            ],
            'categories' => self::getCategoriesSortedByUsage(),
            'categoryCounts' => $categoryCounts,
            'popularTags' => $allTags,
            'beritaTerpopuler' => $beritaTerpopuler,
            'trendingItems' => $trendingItems,
            'ads' => $ads,
        ]);
    }

    public function index(Request $request)
    {
        Gate::authorize('view news');

        $query = News::with('user')->latest('published_at');

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('title', 'like', "%{$search}%")
                    ->orWhere('author', 'like', "%{$search}%")
                    ->orWhere('excerpt', 'like', "%{$search}%");
            });
        }

        if ($request->filled('category') && $request->category !== 'all') {
            $query->where('category', $request->category);
        }

        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        $news = $query->paginate(12)->withQueryString();

        $categoryCounts = News::selectRaw('category, count(*) as total')
            ->whereNotNull('category')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        return Inertia::render('news/index', [
            'news' => $news,
            'filters' => $request->only(['search', 'category', 'status']),
            'categories' => self::getCategoriesSortedByUsage(),
            'categoryCounts' => $categoryCounts,
        ]);
    }

    public function create()
    {
        Gate::authorize('create news');

        $categoryCounts = News::selectRaw('category, count(*) as total')
            ->whereNotNull('category')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        return Inertia::render('news/create', [
            'categories' => self::getCategoriesSortedByUsage(),
            'categoryCounts' => $categoryCounts,
        ]);
    }

    public function store(NewsStoreRequest $request): RedirectResponse
    {
        Gate::authorize('create news');

        $data = $request->validated();
        $data['user_id'] = auth()->id();

        $this->newsService->store(
            $data,
            $request->file('image'),
            $request->file('short_video'),
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Artikel berhasil disimpan.']);

        return to_route('news.index');
    }

    public function uploadImage(Request $request)
    {
        if (!auth()->user()?->can('create news') && !auth()->user()?->can('edit news')) {
            abort(403, 'Unauthorized');
        }

        $request->validate([
            'image' => ['required', 'image', 'mimes:jpeg,png,jpg,webp,gif', 'max:5120'],
        ]);

        $file = $request->file('image');
        $path = $file->store('news/content', 'public');

        return response()->json([
            'url' => '/storage/' . $path,
        ]);
    }

    public function show(News $news)
    {
        if (!auth()->check() && $news->status !== 'published') {
            abort(404);
        }

        $news->increment('views');

        $related = News::published()
            ->where('category', $news->category)
            ->where('id', '!=', $news->id)
            ->latest('published_at')
            ->limit(4)
            ->get(['id', 'title', 'slug', 'category', 'image', 'published_at', 'excerpt', 'views']);

        $relatedIds = $related->pluck('id')->push($news->id)->all();
        $others = News::published()
            ->whereNotIn('id', $relatedIds)
            ->latest('published_at')
            ->limit(5)
            ->get(['id', 'title', 'slug', 'category', 'image', 'published_at', 'excerpt', 'views']);

        $ads = Ad::active()
            ->orderBy('sort_order')
            ->get();

        // ── Build Open Graph meta (server-side, for social media crawlers) ──
        // Gunakan base URL dari request agar bekerja di ngrok / domain custom,
        // bukan dari APP_URL yang mungkin masih 'localhost'.
        $appName  = config('app.name', 'Baraya News');
        $baseUrl  = rtrim(request()->getSchemeAndHttpHost(), '/');
        $imageVal = $news->image;

        if ($imageVal) {
            if (str_starts_with($imageVal, 'http')) {
                // Sudah absolute URL — pakai apa adanya
                $ogImage = $imageVal;
            } elseif (str_starts_with($imageVal, '/')) {
                // Path absolut — tambahkan base URL request
                $ogImage = $baseUrl . $imageVal;
            } else {
                // Path relatif storage (paling umum)
                $ogImage = $baseUrl . '/storage/' . $imageVal;
            }
        } else {
            $ogImage = $baseUrl . '/logoB.png';
        }

        $ogMeta = [
            'title'        => $news->title,
            'description'  => $news->meta_description ?? $news->excerpt ?? '',
            'image'        => $ogImage,
            'url'          => $baseUrl . '/news/' . $news->slug,
            'type'         => 'article',
            'site_name'    => $appName,
            'author'       => $news->author ?? $news->user?->name ?? '',
            'published_at' => $news->published_at?->toIso8601String() ?? '',
            'category'     => $news->category ?? '',
        ];

        return Inertia::render('news/public-show', [
            'article'           => $news->load(['user', 'comments.user']),
            'related'           => $related,
            'others'            => $others,
            'ads'               => $ads,
            'canManageComments' => auth()->user()?->can('delete news') ?? false,
            'og_meta'           => $ogMeta,
        ]);
    }

    public function edit(News $news)
    {
        Gate::authorize('edit news');

        $categoryCounts = News::selectRaw('category, count(*) as total')
            ->whereNotNull('category')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        return Inertia::render('news/edit', [
            'article' => $news,
            'categories' => self::getCategoriesSortedByUsage(),
            'categoryCounts' => $categoryCounts,
        ]);
    }

    public function update(NewsUpdateRequest $request, News $news): RedirectResponse
    {
        Gate::authorize('edit news');

        $data = $request->validated();

        $this->newsService->update(
            $news,
            $data,
            $request->file('image'),
            $request->file('short_video'),
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Artikel berhasil diperbarui.']);

        return to_route('news.index');
    }

    public function destroy(News $news): RedirectResponse
    {
        Gate::authorize('delete news');

        $this->newsService->delete($news);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Artikel berhasil dihapus.']);

        return to_route('news.index');
    }
}
