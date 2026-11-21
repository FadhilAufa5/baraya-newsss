import React, { useState, useMemo } from 'react';
import { Search, X } from 'lucide-react';

interface CategoryTabsProps {
    categories: string[];
    categoryCounts: Record<string, number>;
    totalCount: number;
    activeCategory: string;
    onCategoryClick: (category: string) => void;
}

export function CategoryTabs({
    categories,
    categoryCounts,
    totalCount,
    activeCategory,
    onCategoryClick,
}: CategoryTabsProps) {
    const [search, setSearch] = useState('');
    const [showSearch, setShowSearch] = useState(false);
    const isAllActive = activeCategory === 'Semua' || !activeCategory;

    const filteredCategories = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return categories;
        return categories.filter((cat) => cat.toLowerCase().includes(q));
    }, [categories, search]);

    return (
        <div className="relative border-b border-gray-200 dark:border-gray-800 pb-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
                {/* Search category button / input */}
                {showSearch ? (
                    <div className="flex items-center rounded-full border border-red-500 bg-white dark:bg-gray-800 px-2.5 py-1 text-xs shrink-0 shadow-xs">
                        <Search className="size-3.5 text-red-500 mr-1.5 shrink-0" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari kategori..."
                            className="w-28 sm:w-36 bg-transparent text-xs text-gray-800 dark:text-gray-100 placeholder:text-gray-400 outline-none"
                            autoFocus
                        />
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setShowSearch(false);
                            }}
                            className="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 ml-1"
                        >
                            <X className="size-3" />
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => setShowSearch(true)}
                        className="shrink-0 flex items-center gap-1 rounded-full border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:border-red-400 hover:text-red-600 transition-colors"
                        title="Cari kategori"
                    >
                        <Search className="size-3.5" />
                        <span className="hidden sm:inline">Cari</span>
                    </button>
                )}

                {/* Tab: Semua Kategori */}
                <button
                    onClick={() => onCategoryClick('Semua')}
                    className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        isAllActive
                            ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-600/30'
                            : 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
                    }`}
                >
                    <span>Semua Kategori</span>
                    <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                            isAllActive
                                ? 'bg-red-700 text-white'
                                : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                        }`}
                    >
                        {totalCount}
                    </span>
                </button>

                {/* Categories Tabs */}
                {filteredCategories.map((cat) => {
                    const count = categoryCounts[cat] ?? 0;
                    const isSelected = activeCategory === cat;
                    return (
                        <button
                            key={cat}
                            onClick={() => onCategoryClick(cat)}
                            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                isSelected
                                    ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-600/30'
                                    : 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
                            }`}
                        >
                            <span>{cat}</span>
                            {count > 0 && (
                                <span
                                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                                        isSelected
                                            ? 'bg-red-700 text-white'
                                            : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                                    }`}
                                >
                                    {count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
