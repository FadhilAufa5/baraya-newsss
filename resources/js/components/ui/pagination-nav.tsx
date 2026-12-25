import React from 'react';
import { router } from '@inertiajs/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface PaginationLinkItem {
    url: string | null;
    label: string;
    active: boolean;
}

/**
 * Menghasilkan daftar nomor halaman dengan sliding window dan elipsis ('...')
 * sehingga tombol angka tidak pernah menumpuk meskipun total halaman banyak.
 */
export function getPageNumbers(
    current: number,
    total: number,
    compact = false,
): (number | '...')[] {
    if (total <= 1) return [];

    if (compact) {
        if (total <= 5) {
            return Array.from({ length: total }, (_, i) => i + 1);
        }
        if (current <= 2) {
            return [1, 2, 3, '...', total];
        }
        if (current >= total - 1) {
            return [1, '...', total - 2, total - 1, total];
        }
        return [1, '...', current, '...', total];
    }

    if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
    }

    if (current <= 3) {
        return [1, 2, 3, 4, '...', total];
    }

    if (current >= total - 2) {
        return [1, '...', total - 3, total - 2, total - 1, total];
    }

    return [1, '...', current - 1, current, current + 1, '...', total];
}

/**
 * Mengambil URL relatif untuk halaman target sambil mempertahankan query string aktif.
 */
export function resolvePageUrl(
    page: number,
    links?: PaginationLinkItem[],
): string {
    if (links?.length) {
        const exact = links.find((l) => l.label.trim() === String(page) && l.url);
        if (exact?.url) {
            try {
                const parsed = new URL(exact.url, 'http://localhost');
                return `${parsed.pathname}${parsed.search}`;
            } catch {
                return exact.url;
            }
        }

        const sample = links.find((l) => l.url)?.url;
        if (sample) {
            try {
                const parsed = new URL(sample, 'http://localhost');
                parsed.searchParams.set('page', String(page));
                return `${parsed.pathname}${parsed.search}`;
            } catch {
                // fallback below
            }
        }
    }

    if (typeof window !== 'undefined') {
        const parsed = new URL(window.location.href);
        parsed.searchParams.set('page', String(page));
        return `${parsed.pathname}${parsed.search}`;
    }

    return `?page=${page}`;
}

export interface PaginationNavProps {
    currentPage: number;
    lastPage: number;
    links?: PaginationLinkItem[];
    onPageChange?: (page: number) => void;
    variant?: 'portal' | 'admin';
    tone?: 'brand' | 'neutral';
    preserveState?: boolean;
    preserveScroll?: boolean;
    summary?: React.ReactNode;
    className?: string;
}

export function PaginationNav({
    currentPage,
    lastPage,
    links,
    onPageChange,
    variant = 'admin',
    tone = 'brand',
    preserveState = true,
    preserveScroll = false,
    summary,
    className,
}: PaginationNavProps) {
    if (!lastPage || lastPage <= 1) return null;

    const safeCurrent = Math.min(Math.max(1, currentPage || 1), lastPage);

    const navigateTo = (page: number) => {
        if (page < 1 || page > lastPage || page === safeCurrent) return;
        if (onPageChange) {
            onPageChange(page);
            return;
        }
        const url = resolvePageUrl(page, links);
        router.get(url, {}, { preserveState, preserveScroll });
    };

    const desktopItems = getPageNumbers(safeCurrent, lastPage, false);
    const mobileItems = getPageNumbers(safeCurrent, lastPage, true);

    const renderPageItems = (items: (number | '...')[], isMobile: boolean) => {
        if (variant === 'portal') {
            return (
                <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5">
                    <button
                        type="button"
                        disabled={safeCurrent <= 1}
                        onClick={() => navigateTo(safeCurrent - 1)}
                        aria-label="Halaman sebelumnya"
                        className={cn(
                            'inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border font-bold transition-all whitespace-nowrap select-none',
                            isMobile ? 'size-8 text-xs' : 'h-9 px-3 text-xs',
                            safeCurrent <= 1
                                ? 'border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer',
                        )}
                    >
                        <ChevronLeft className="size-3.5 shrink-0" />
                        {!isMobile && <span>Sebelumnya</span>}
                    </button>

                    {items.map((item, idx) =>
                        item === '...' ? (
                            <span
                                key={`ellipsis-${idx}`}
                                className={cn(
                                    'inline-flex shrink-0 items-center justify-center text-xs font-semibold text-gray-400 dark:text-gray-500 select-none',
                                    isMobile ? 'w-5 h-8' : 'w-7 h-9',
                                )}
                                aria-hidden="true"
                            >
                                …
                            </span>
                        ) : (
                            <button
                                key={`page-${item}`}
                                type="button"
                                onClick={() => navigateTo(item)}
                                aria-label={`Halaman ${item}`}
                                aria-current={item === safeCurrent ? 'page' : undefined}
                                className={cn(
                                    'inline-flex shrink-0 items-center justify-center rounded-lg border font-bold tabular-nums transition-all cursor-pointer whitespace-nowrap',
                                    isMobile ? 'min-w-8 h-8 px-2 text-xs' : 'min-w-9 h-9 px-2.5 text-xs',
                                    item === safeCurrent
                                        ? 'border-red-600 bg-red-600 text-white shadow-xs shadow-red-600/30'
                                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-400',
                                )}
                            >
                                {item}
                            </button>
                        ),
                    )}

                    <button
                        type="button"
                        disabled={safeCurrent >= lastPage}
                        onClick={() => navigateTo(safeCurrent + 1)}
                        aria-label="Halaman berikutnya"
                        className={cn(
                            'inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border font-bold transition-all whitespace-nowrap select-none',
                            isMobile ? 'size-8 text-xs' : 'h-9 px-3 text-xs',
                            safeCurrent >= lastPage
                                ? 'border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer',
                        )}
                    >
                        {!isMobile && <span>Berikutnya</span>}
                        <ChevronRight className="size-3.5 shrink-0" />
                    </button>
                </div>
            );
        }

        return (
            <div className="flex flex-nowrap items-center gap-1">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="size-8 shrink-0 p-0 rounded-lg"
                    disabled={safeCurrent <= 1}
                    onClick={() => navigateTo(safeCurrent - 1)}
                    aria-label="Halaman sebelumnya"
                >
                    <ChevronLeft className="size-4" />
                </Button>

                {items.map((item, idx) =>
                    item === '...' ? (
                        <span
                            key={`ellipsis-${idx}`}
                            className={cn(
                                'flex shrink-0 items-center justify-center text-xs font-semibold text-muted-foreground select-none',
                                isMobile ? 'w-5 h-8' : 'w-7 h-8',
                            )}
                            aria-hidden="true"
                        >
                            …
                        </span>
                    ) : (
                        <Button
                            key={`page-${item}`}
                            type="button"
                            variant={item === safeCurrent ? 'default' : 'outline'}
                            size="sm"
                            aria-label={`Halaman ${item}`}
                            aria-current={item === safeCurrent ? 'page' : undefined}
                            onClick={() => navigateTo(item)}
                            className={cn(
                                'h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium tabular-nums transition-all whitespace-nowrap',
                                isMobile ? 'min-w-8' : 'min-w-8',
                                item === safeCurrent
                                    ? tone === 'neutral'
                                        ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                                        : 'bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-xs'
                                    : tone === 'neutral'
                                        ? 'hover:bg-accent hover:text-accent-foreground'
                                        : 'hover:border-red-400 hover:text-red-600 dark:hover:text-red-400',
                            )}
                        >
                            {item}
                        </Button>
                    ),
                )}

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="size-8 shrink-0 p-0 rounded-lg"
                    disabled={safeCurrent >= lastPage}
                    onClick={() => navigateTo(safeCurrent + 1)}
                    aria-label="Halaman berikutnya"
                >
                    <ChevronRight className="size-4" />
                </Button>
            </div>
        );
    };

    return (
        <nav
            aria-label="Navigasi halaman"
            className={cn(
                'flex flex-col sm:flex-row items-center gap-3',
                summary ? 'justify-between' : 'justify-center',
                className,
            )}
        >
            {summary && <div className="shrink-0">{summary}</div>}

            <div className="flex sm:hidden justify-center max-w-full">
                {renderPageItems(mobileItems, true)}
            </div>
            <div className="hidden sm:flex justify-center">
                {renderPageItems(desktopItems, false)}
            </div>
        </nav>
    );
}
