import React from 'react';
import { PaginationNav } from '@/components/ui/pagination-nav';
import type { PaginationLink } from './types';

interface NewsPaginationProps {
    currentPage: number;
    lastPage: number;
    links: PaginationLink[];
}

export function NewsPagination({
    currentPage,
    lastPage,
    links,
}: NewsPaginationProps) {
    if (lastPage <= 1) return null;

    return (
        <PaginationNav
            currentPage={currentPage}
            lastPage={lastPage}
            links={links}
            variant="portal"
            preserveState={true}
            preserveScroll={false}
            className="pt-8 border-t border-gray-200 dark:border-gray-800"
            summary={
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    Halaman{' '}
                    <span className="font-bold text-gray-800 dark:text-gray-200">
                        {currentPage}
                    </span>{' '}
                    dari{' '}
                    <span className="font-bold text-gray-800 dark:text-gray-200">
                        {lastPage}
                    </span>
                </p>
            }
        />
    );
}
