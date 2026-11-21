import * as React from 'react';
import { useState, useMemo, useRef, useEffect } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Search, Check, ChevronsUpDown, Tag, Flame, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchableCategorySelectProps {
    value?: string;
    onValueChange: (value: string) => void;
    categories: string[];
    categoryCounts?: Record<string, number>;
    placeholder?: string;
    searchPlaceholder?: string;
    allowAll?: boolean;
    allLabel?: string;
    className?: string;
    id?: string;
    disabled?: boolean;
}

export function SearchableCategorySelect({
    value,
    onValueChange,
    categories = [],
    categoryCounts = {},
    placeholder = 'Pilih kategori...',
    searchPlaceholder = 'Cari kategori...',
    allowAll = false,
    allLabel = 'Semua Kategori',
    className,
    id,
    disabled = false,
}: SearchableCategorySelectProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    // Focus input when popover opens
    useEffect(() => {
        if (open) {
            const timer = setTimeout(() => {
                inputRef.current?.focus();
            }, 100);
            return () => clearTimeout(timer);
        } else {
            setSearch('');
        }
    }, [open]);

    // Categories filtered by search
    const filteredCategories = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return categories;
        return categories.filter((cat) => cat.toLowerCase().includes(query));
    }, [categories, search]);

    // Current selected label
    const selectedLabel = useMemo(() => {
        if (!value || value === 'all') {
            return allowAll ? allLabel : placeholder;
        }
        return value;
    }, [value, allowAll, allLabel, placeholder]);

    const handleSelect = (catValue: string) => {
        onValueChange(catValue);
        setOpen(false);
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    id={id}
                    disabled={disabled}
                    className={cn(
                        'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs transition-colors',
                        'hover:bg-accent/50 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
                        'disabled:cursor-not-allowed disabled:opacity-50',
                        !value && 'text-muted-foreground',
                        className
                    )}
                    aria-expanded={open}
                >
                    <div className="flex items-center gap-2 truncate">
                        <Tag className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{selectedLabel}</span>
                    </div>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50 ml-1.5" />
                </button>
            </PopoverTrigger>
            <PopoverContent
                className="w-(--radix-popover-trigger-width) min-w-[240px] max-w-[320px] p-0 shadow-lg border border-border bg-popover"
                align="start"
                sideOffset={4}
            >
                {/* Search Bar */}
                <div className="flex items-center border-b border-border px-3 py-2">
                    <Search className="size-3.5 shrink-0 text-muted-foreground mr-2" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={searchPlaceholder}
                        className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="p-0.5 text-muted-foreground hover:text-foreground"
                            aria-label="Hapus pencarian"
                        >
                            <X className="size-3.5" />
                        </button>
                    )}
                </div>

                {/* Categories List */}
                <div className="max-h-60 overflow-y-auto p-1 text-xs">
                    {allowAll && !search && (
                        <button
                            type="button"
                            onClick={() => handleSelect('all')}
                            className={cn(
                                'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors',
                                (!value || value === 'all')
                                    ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 font-bold'
                                    : 'text-foreground hover:bg-accent'
                            )}
                        >
                            <span>{allLabel}</span>
                            {(!value || value === 'all') && (
                                <Check className="size-3.5 text-red-600 dark:text-red-400 shrink-0" />
                            )}
                        </button>
                    )}

                    {filteredCategories.length > 0 ? (
                        filteredCategories.map((cat, idx) => {
                            const isSelected = value === cat;
                            const count = categoryCounts[cat] ?? 0;
                            const isPopular = count > 0 && idx < 5; // Top 5 frequently used

                            return (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => handleSelect(cat)}
                                    className={cn(
                                        'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer',
                                        isSelected
                                            ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 font-bold'
                                            : 'text-foreground hover:bg-accent'
                                    )}
                                >
                                    <div className="flex items-center gap-2 truncate">
                                        <span className="truncate">{cat}</span>
                                        {isPopular && (
                                            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-orange-600 dark:text-orange-400 bg-orange-100 dark:bg-orange-950/50 px-1.5 py-0.2 rounded">
                                                <Flame className="size-2.5" /> Sering
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                        {count > 0 && (
                                            <span className="text-[10px] text-muted-foreground font-mono">
                                                {count}
                                            </span>
                                        )}
                                        {isSelected && (
                                            <Check className="size-3.5 text-red-600 dark:text-red-400" />
                                        )}
                                    </div>
                                </button>
                            );
                        })
                    ) : (
                        <div className="p-3 text-center text-xs text-muted-foreground">
                            Kategori tidak ditemukan
                        </div>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    );
}
