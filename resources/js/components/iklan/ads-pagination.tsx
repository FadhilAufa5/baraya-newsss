import { PaginationNav } from '@/components/ui/pagination-nav';
import type { PaginatedData } from './types';

interface Props {
    ads: PaginatedData;
}

export default function AdsPagination({ ads }: Props) {
    if (ads.last_page <= 1) return null;

    return (
        <PaginationNav
            currentPage={ads.current_page}
            lastPage={ads.last_page}
            links={ads.links}
            variant="admin"
            preserveState={true}
        />
    );
}
