import { Head, router, useForm } from '@inertiajs/react';
import DOMPurify from 'dompurify';
import {
    Inbox,
    Send,
    FileText,
    Star,
    Trash2,
    Search,
    RefreshCw,
    Reply,
    Forward,
    ChevronLeft,
    ChevronRight,
    Mail,
    MailOpen,
    RotateCcw,
    Loader2,
    Pencil,
    X,
    AlertCircle,
    Link2,
    Copy,
    Check,
    CheckCheck,
    Download,
    ImageIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import type {BreadcrumbItem} from '@/types';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Email', href: '/email' },
];

interface EmailItem {
    id: number;
    to_email: string;
    to_name: string | null;
    subject: string;
    body: string;
    status: 'draft' | 'sent' | 'failed';
    folder: string;
    is_read: boolean;
    is_starred: boolean;
    cc: string | null;
    bcc: string | null;
    sent_at: string | null;
    created_at: string;
}

interface PaginatedEmails {
    data: EmailItem[];
    current_page: number;
    last_page: number;
    total: number;
    links: { url: string | null; label: string; active: boolean }[];
}

interface Counts {
    inbox: number;
    sent: number;
    draft: number;
    starred: number;
    trash: number;
    unread: number;
}

interface GmailStatus {
    connected: boolean;
    email: string | null;
    central_email?: string;
    connected_at?: string | null;
    can_manage_gmail?: boolean;
}

interface GmailMessageSummary {
    id: string;
    thread_id: string;
    from_name: string | null;
    from_email: string;
    from_raw: string;
    subject: string;
    snippet: string;
    is_read: boolean;
    is_starred: boolean;
    read_in_app?: boolean;
    read_at?: string | null;
    date_short: string;
    date_full: string;
    timestamp: number;
}

interface GmailImageItem {
    id: string;
    attachment_id: string | null;
    filename: string;
    mime_type: string;
    size: number;
    is_inline: boolean;
    url: string;
    download_url: string;
}

interface GmailMessageDetail extends GmailMessageSummary {
    to: string;
    cc: string;
    body_html: string | null;
    body_text: string | null;
    images?: GmailImageItem[];
}

interface Props {
    emails: PaginatedEmails;
    counts: Counts;
    folder: string;
    filters: { search: string; folder: string };
    users: { id: number; name: string; email: string }[];
    gmailStatus?: GmailStatus;
    oauthError?: string | null;
    oauthSuccess?: string | null;
}

const FOLDERS = [
    { key: 'inbox', label: 'Kotak Masuk', icon: Inbox, countKey: 'inbox' },
    { key: 'sent', label: 'Terkirim', icon: Send, countKey: 'sent' },
    { key: 'draft', label: 'Draf', icon: FileText, countKey: 'draft' },
    { key: 'starred', label: 'Berbintang', icon: Star, countKey: 'starred' },
    { key: 'trash', label: 'Sampah', icon: Trash2, countKey: 'trash' },
] as const;

const STATUS_MAP: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    sent: { label: 'Terkirim', variant: 'default' },
    draft: { label: 'Draf', variant: 'secondary' },
    failed: { label: 'Gagal', variant: 'destructive' },
};

function stripHtml(html: string) {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function htmlToReadableText(html: string): string {
    if (typeof document === 'undefined') {
        return stripHtml(html);
    }

    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
    });

    return (container.innerText || container.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function sanitizeEmailHtml(html: string, allowStyleTag = false): string {
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
        ...(allowStyleTag ? { ADD_TAGS: ['style'] } : {}),
        FORBID_TAGS: [
            'script',
            ...(allowStyleTag ? [] : ['style']),
            'iframe',
            'object',
            'embed',
            'form',
            'input',
            'button',
            'textarea',
            'select',
        ],
        FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
        ADD_ATTR: ['target', 'rel'],
    });
}

function formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) {
return '';
}

    if (bytes < 1024) {
return `${bytes} B`;
}

    if (bytes < 1024 * 1024) {
return `${(bytes / 1024).toFixed(1)} KB`;
}

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractImagesFromHtml(html: string, existingUrls: Set<string>): GmailImageItem[] {
    if (typeof DOMParser === 'undefined' || !html) {
return [];
}

    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const imgs = Array.from(doc.querySelectorAll('img'));
        const extracted: GmailImageItem[] = [];
        const seen = new Set(existingUrls);

        imgs.forEach((img, idx) => {
            const src = img.getAttribute('src')?.trim();

            if (!src || seen.has(src)) {
return;
}

            if (!src.startsWith('http://') && !src.startsWith('https://') && !src.startsWith('/gmail/messages/') && !src.startsWith('data:image/')) {
                return;
            }

            // Skip common 1x1 tracking pixels
            const w = Number(img.getAttribute('width') || 0);
            const h = Number(img.getAttribute('height') || 0);

            if ((w > 0 && w <= 3) || (h > 0 && h <= 3)) {
return;
}

            seen.add(src);
            const alt = img.getAttribute('alt')?.trim();
            let filename = alt && alt.length <= 48 ? alt.replace(/[^a-zA-Z0-9._-]/g, '_') : '';

            if (!filename) {
                try {
                    const urlPath = new URL(src, window.location.origin).pathname;
                    const lastSeg = urlPath.split('/').pop() || '';
                    filename = lastSeg.includes('.') ? lastSeg.slice(0, 48) : `gambar-${idx + 1}.jpg`;
                } catch {
                    filename = `gambar-${idx + 1}.jpg`;
                }
            } else if (!filename.includes('.')) {
                filename += '.jpg';
            }

            extracted.push({
                id: `ext-${idx}-${filename}`,
                attachment_id: null,
                filename,
                mime_type: 'image/*',
                size: 0,
                is_inline: true,
                url: src,
                download_url: src,
            });
        });

        return extracted;
    } catch {
        return [];
    }
}

function EmailHtmlViewer({ html }: { html: string }) {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState<number>(360);

    const srcDoc = useMemo(() => {
        return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<base target="_blank" />
<style>
    html, body {
        margin: 0;
        padding: 0;
        background-color: #ffffff;
        color: #1f2937;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        font-size: 14px;
        line-height: 1.6;
        word-break: break-word;
        overflow-wrap: anywhere;
        -webkit-user-select: text;
        user-select: text;
    }
    body {
        padding: 20px;
        overflow-x: auto;
    }
    img {
        max-width: 100%;
        height: auto;
    }
    table {
        max-width: 100%;
    }
    pre, code {
        white-space: pre-wrap;
        word-break: break-word;
    }
    a {
        color: #dc2626;
    }
    blockquote {
        margin: 12px 0;
        padding-left: 12px;
        border-left: 3px solid #e5e7eb;
        color: #4b5563;
    }
</style>
</head>
<body>${html}</body>
</html>`;
    }, [html]);

    const updateHeight = useCallback(() => {
        const iframe = iframeRef.current;

        if (!iframe) {
return;
}

        try {
            const doc = iframe.contentDocument;

            if (!doc?.body) {
return;
}

            const measured = Math.max(
                doc.body.scrollHeight,
                doc.documentElement?.scrollHeight || 0,
                160,
            );
            setHeight(measured + 16);
        } catch {
            // Ignore cross-origin edge cases
        }
    }, []);

    useEffect(() => {
        const iframe = iframeRef.current;

        if (!iframe) {
return;
}

        let observer: ResizeObserver | null = null;
        const bindObservers = () => {
            updateHeight();

            try {
                const doc = iframe.contentDocument;

                if (!doc?.body) {
return;
}

                if (typeof ResizeObserver !== 'undefined') {
                    observer = new ResizeObserver(() => updateHeight());
                    observer.observe(doc.body);
                }

                doc.querySelectorAll('img').forEach((img) => {
                    if (!img.complete) {
                        img.addEventListener('load', updateHeight, { once: true });
                        img.addEventListener('error', updateHeight, { once: true });
                    }
                });
            } catch {
                // Ignore
            }
        };

        iframe.addEventListener('load', bindObservers);
        const t1 = window.setTimeout(updateHeight, 120);
        const t2 = window.setTimeout(updateHeight, 450);

        return () => {
            iframe.removeEventListener('load', bindObservers);
            window.clearTimeout(t1);
            window.clearTimeout(t2);
            observer?.disconnect();
        };
    }, [srcDoc, updateHeight]);

    return (
        <div className="overflow-hidden rounded-lg border bg-white shadow-2xs">
            <iframe
                ref={iframeRef}
                title="Isi Email"
                srcDoc={srcDoc}
                sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                style={{ height: `${height}px` }}
                className="w-full border-0 bg-white block"
            />
        </div>
    );
}

function getInitials(name: string | null, email: string) {
    const cleanName = name?.trim();

    if (cleanName) {
        const parts = cleanName.split(/\s+/);

        if (parts.length > 1) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }

        return cleanName.substring(0, 2).toUpperCase();
    }

    return (email || 'GM').substring(0, 2).toUpperCase();
}

const AVATAR_COLORS = [
    'bg-rose-600',
    'bg-blue-600',
    'bg-emerald-600',
    'bg-violet-600',
    'bg-amber-600',
    'bg-pink-600',
    'bg-cyan-600',
    'bg-indigo-600',
    'bg-teal-600',
    'bg-orange-600',
];

function avatarColor(str: string) {
    let hash = 0;

    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }

    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function EmailIndex({
    emails,
    counts,
    folder,
    filters,
    gmailStatus,
    oauthError,
}: Props) {
    // ── Local DB Folder State (Sent, Draft, Starred, Trash) ───────────────────
    const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
    const [composeOpen, setComposeOpen] = useState(false);
    const [search, setSearch] = useState(filters.search || '');

    // ── Gmail API State (Kotak Masuk) ─────────────────────────────────────────
    const isInbox = folder === 'inbox';
    const [gmailConnected, setGmailConnected] = useState<boolean>(gmailStatus?.connected ?? false);
    const [gmailEmail, setGmailEmail] = useState<string | null>(
        gmailStatus?.email ?? gmailStatus?.central_email ?? 'barayanewsbogor@gmail.com',
    );
    const [centralEmail] = useState<string>(gmailStatus?.central_email ?? 'barayanewsbogor@gmail.com');
    const [canManageGmail, setCanManageGmail] = useState<boolean>(gmailStatus?.can_manage_gmail ?? false);
    const [gmailRequiresReconnect, setGmailRequiresReconnect] = useState(false);

    const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
    const [gmailCounts, setGmailCounts] = useState<{ inbox: number; unread: number } | null>(null);
    const [gmailTotalEstimate, setGmailTotalEstimate] = useState<number>(0);
    const [gmailLoading, setGmailLoading] = useState<boolean>(false);
    const [gmailError, setGmailError] = useState<string | null>(oauthError ?? null);

    // Gmail pagination stack (nextPageToken)
    const [pageTokens, setPageTokens] = useState<string[]>(['']);
    const [currentPageIdx, setCurrentPageIdx] = useState<number>(0);
    const [nextPageToken, setNextPageToken] = useState<string | null>(null);
    const [activeGmailQuery, setActiveGmailQuery] = useState<string>(filters.search || '');

    // Gmail selected email & detail state
    const [selectedGmailSummary, setSelectedGmailSummary] = useState<GmailMessageSummary | null>(null);
    const [selectedGmailDetail, setSelectedGmailDetail] = useState<GmailMessageDetail | null>(null);
    const [detailLoading, setDetailLoading] = useState<boolean>(false);
    const [detailError, setDetailError] = useState<string | null>(null);
    const [copiedMessage, setCopiedMessage] = useState<boolean>(false);
    const [downloadingImageId, setDownloadingImageId] = useState<string | null>(null);

    const listAbortRef = useRef<AbortController | null>(null);
    const detailAbortRef = useRef<AbortController | null>(null);

    const { data, setData, post, processing, reset, errors } = useForm({
        to_email: '',
        to_name: '',
        subject: '',
        body: '',
        cc: '',
        bcc: '',
        action: 'send' as 'send' | 'draft',
    });

    // Show OAuth errors passed via redirect session if any
    useEffect(() => {
        if (oauthError) {
            toast.error(oauthError);
        }
    }, [oauthError]);

    // Configure DOMPurify link safety once
    useEffect(() => {
        DOMPurify.addHook('afterSanitizeAttributes', (node) => {
            if (node.tagName === 'A') {
                node.setAttribute('target', '_blank');
                node.setAttribute('rel', 'noopener noreferrer');
            }
        });

        return () => {
            DOMPurify.removeAllHooks();
        };
    }, []);

    // Fetch Gmail Inbox list from Laravel backend
    const fetchGmailInbox = useCallback(
        async (queryStr: string, tokenForPage: string | null, resetPagination = false) => {
            listAbortRef.current?.abort();
            const controller = new AbortController();
            listAbortRef.current = controller;

            setGmailLoading(true);
            setGmailError(null);

            try {
                const params = new URLSearchParams();

                if (queryStr.trim()) {
params.set('q', queryStr.trim());
}

                if (tokenForPage) {
params.set('pageToken', tokenForPage);
}

                const url = `/gmail/messages${params.toString() ? `?${params.toString()}` : ''}`;
                const response = await fetch(url, {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    credentials: 'same-origin',
                    signal: controller.signal,
                });

                const payload = await response.json().catch(() => ({}));

                if (!response.ok) {
                    if (response.status === 401) {
                        setGmailConnected(false);
                        setGmailRequiresReconnect(Boolean(payload.requires_reconnect));

                        if (typeof payload.can_manage_gmail === 'boolean') {
                            setCanManageGmail(payload.can_manage_gmail);
                        }

                        setGmailMessages([]);
                        setNextPageToken(null);

                        if (payload.requires_reconnect && payload.message) {
                            setGmailError(payload.message);
                        }

                        return;
                    }

                    throw new Error(payload.message || 'Gagal memuat email dari Gmail.');
                }

                setGmailConnected(true);
                setGmailRequiresReconnect(false);

                if (payload.email) {
setGmailEmail(payload.email);
}

                if (typeof payload.can_manage_gmail === 'boolean') {
                    setCanManageGmail(payload.can_manage_gmail);
                }

                setGmailMessages(Array.isArray(payload.messages) ? payload.messages : []);
                setNextPageToken(payload.next_page_token ?? null);
                setGmailTotalEstimate(Number(payload.result_size_estimate ?? 0));

                if (payload.counts) {
                    setGmailCounts({
                        inbox: Number(payload.counts.inbox ?? 0),
                        unread: Number(payload.counts.unread ?? 0),
                    });
                }

                if (resetPagination) {
                    setPageTokens(['']);
                    setCurrentPageIdx(0);
                }
            } catch (err) {
                if ((err as Error).name === 'AbortError') {
return;
}

                setGmailError((err as Error).message || 'Terjadi kesalahan saat memuat Kotak Masuk Gmail.');
            } finally {
                if (!controller.signal.aborted) {
                    setGmailLoading(false);
                }
            }
        },
        [],
    );

    // Fetch single Gmail message detail & mark as read
    const fetchGmailDetail = useCallback(async (summary: GmailMessageSummary) => {
        detailAbortRef.current?.abort();
        const controller = new AbortController();
        detailAbortRef.current = controller;

        const wasUnread = !summary.is_read;

        // Optimistically mark clicked message as read and decrement unread badge
        setSelectedGmailSummary({ ...summary, is_read: true, read_in_app: true });

        if (wasUnread) {
            setGmailMessages((prev) =>
                prev.map((m) => (m.id === summary.id ? { ...m, is_read: true, read_in_app: true } : m)),
            );
            setGmailCounts((prev) =>
                prev ? { ...prev, unread: Math.max(0, prev.unread - 1) } : prev,
            );
        }

        setSelectedGmailDetail(null);
        setDetailLoading(true);
        setDetailError(null);

        try {
            const response = await fetch(`/gmail/messages/${encodeURIComponent(summary.id)}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                },
                credentials: 'same-origin',
                signal: controller.signal,
            });

            const payload = await response.json().catch(() => ({}));

            if (!response.ok) {
                if (response.status === 401) {
                    setGmailConnected(false);
                    setGmailRequiresReconnect(Boolean(payload.requires_reconnect));
                }

                throw new Error(payload.message || 'Gagal memuat isi email.');
            }

            setSelectedGmailDetail(payload.message as GmailMessageDetail);
        } catch (err) {
            if ((err as Error).name === 'AbortError') {
return;
}

            if (wasUnread) {
                setGmailMessages((prev) =>
                    prev.map((m) => (m.id === summary.id ? { ...m, is_read: false, read_in_app: false } : m)),
                );
                setGmailCounts((prev) =>
                    prev ? { ...prev, unread: prev.unread + 1 } : prev,
                );
            }

            setDetailError((err as Error).message || 'Gagal membaca detail email.');
        } finally {
            if (!controller.signal.aborted) {
                setDetailLoading(false);
            }
        }
    }, []);

    // Load Gmail status & inbox on mount / when entering inbox folder
    useEffect(() => {
        if (!isInbox) {
return;
}

        let active = true;

        const initInbox = async () => {
            if (gmailStatus?.connected) {
                await fetchGmailInbox(activeGmailQuery, null, true);

                return;
            }

            // Double-check /gmail/status endpoint in case of client navigation
            try {
                const res = await fetch('/gmail/status', {
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    credentials: 'same-origin',
                });

                if (!res.ok || !active) {
return;
}

                const statusPayload = (await res.json()) as GmailStatus;

                if (!active) {
return;
}

                setGmailConnected(statusPayload.connected);
                setGmailEmail(statusPayload.email);

                if (typeof statusPayload.can_manage_gmail === 'boolean') {
                    setCanManageGmail(statusPayload.can_manage_gmail);
                }

                if (statusPayload.connected) {
                    await fetchGmailInbox(activeGmailQuery, null, true);
                }
            } catch {
                // Keep initial state silently
            }
        };

        void initInbox();

        return () => {
            active = false;
            listAbortRef.current?.abort();
            detailAbortRef.current?.abort();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isInbox]);

    // Debounced search when typing in Gmail Kotak Masuk
    const searchMountedRef = useRef(false);
    useEffect(() => {
        if (!isInbox || !gmailConnected) {
return;
}

        if (!searchMountedRef.current) {
            searchMountedRef.current = true;

            return;
        }

        const timer = window.setTimeout(() => {
            if (search === activeGmailQuery) {
return;
}

            setActiveGmailQuery(search);
            setSelectedGmailSummary(null);
            setSelectedGmailDetail(null);
            void fetchGmailInbox(search, null, true);
        }, 450);

        return () => window.clearTimeout(timer);
    }, [search, isInbox, gmailConnected, activeGmailQuery, fetchGmailInbox]);

    const switchFolder = (f: string) => {
        setSelectedEmail(null);
        setSelectedGmailSummary(null);
        setSelectedGmailDetail(null);
        router.get('/email', { folder: f }, { preserveState: false });
    };

    const handleSearch = () => {
        if (isInbox) {
            if (!gmailConnected) {
return;
}

            setActiveGmailQuery(search);
            setSelectedGmailSummary(null);
            setSelectedGmailDetail(null);
            void fetchGmailInbox(search, null, true);

            return;
        }

        router.get('/email', { folder, search }, { preserveState: true });
    };

    const handleClearSearch = () => {
        setSearch('');

        if (isInbox) {
            setActiveGmailQuery('');

            if (gmailConnected) {
                setSelectedGmailSummary(null);
                setSelectedGmailDetail(null);
                void fetchGmailInbox('', null, true);
            }

            return;
        }

        router.get('/email', { folder }, { preserveState: true });
    };

    const handleRefresh = () => {
        if (isInbox) {
            if (!gmailConnected) {
                void fetchGmailInbox(activeGmailQuery, null, true);

                return;
            }

            void fetchGmailInbox(activeGmailQuery, null, true);

            return;
        }

        router.reload();
    };

    const handleGmailNextPage = () => {
        if (!nextPageToken || gmailLoading) {
return;
}

        const nextIdx = currentPageIdx + 1;
        const updatedTokens = [...pageTokens.slice(0, nextIdx), nextPageToken];
        setPageTokens(updatedTokens);
        setCurrentPageIdx(nextIdx);
        void fetchGmailInbox(activeGmailQuery, nextPageToken, false);
    };

    const handleGmailPrevPage = () => {
        if (currentPageIdx <= 0 || gmailLoading) {
return;
}

        const prevIdx = currentPageIdx - 1;
        const prevToken = pageTokens[prevIdx] || null;
        setCurrentPageIdx(prevIdx);
        void fetchGmailInbox(activeGmailQuery, prevToken, false);
    };

    const handleMarkRead = (email: EmailItem) => {
        if (!email.is_read) {
            router.post(`/email/${email.id}/read`, {}, { preserveState: true });
        }

        setSelectedEmail(email);
    };

    const handleStar = (e: React.MouseEvent, email: EmailItem) => {
        e.stopPropagation();
        router.post(`/email/${email.id}/star`, {}, { preserveState: true });
    };

    const handleDelete = (e: React.MouseEvent | null, id: number) => {
        e?.stopPropagation();

        if (confirm('Pindahkan email ke sampah?')) {
            if (selectedEmail?.id === id) {
setSelectedEmail(null);
}

            router.delete(`/email/${id}`, { preserveState: true });
        }
    };

    const handleForceDelete = (id: number) => {
        if (confirm('Hapus permanen? Tindakan ini tidak dapat dibatalkan.')) {
            setSelectedEmail(null);
            router.delete(`/email/${id}/force`, { preserveState: true });
        }
    };

    const handleRestore = (e: React.MouseEvent | null, id: number) => {
        e?.stopPropagation();
        router.post(`/email/${id}/restore`, {}, { preserveState: true });
    };

    const submitCompose = (action: 'send' | 'draft') => {
        setData('action', action);
        post('/email', {
            onSuccess: () => {
                reset();
                setComposeOpen(false);
            },
        });
    };

    const sanitizedLocalBody = useMemo(() => {
        if (!selectedEmail?.body) {
return '';
}

        return sanitizeEmailHtml(selectedEmail.body);
    }, [selectedEmail]);

    const sanitizedGmailBody = useMemo(() => {
        if (!selectedGmailDetail?.body_html) {
return null;
}

        return sanitizeEmailHtml(selectedGmailDetail.body_html, true);
    }, [selectedGmailDetail]);

    const downloadableImages = useMemo(() => {
        if (!selectedGmailDetail) {
return [];
}

        const attachedImages = selectedGmailDetail.images ?? [];
        const existingUrls = new Set(attachedImages.map((img) => img.url));
        const inlineExternal = sanitizedGmailBody
            ? extractImagesFromHtml(sanitizedGmailBody, existingUrls)
            : [];

        return [...attachedImages, ...inlineExternal];
    }, [selectedGmailDetail, sanitizedGmailBody]);

    const handleCopyMessage = async () => {
        if (isInbox && selectedGmailDetail) {
            const bodyText =
                selectedGmailDetail.body_text?.trim() ||
                (selectedGmailDetail.body_html ? htmlToReadableText(selectedGmailDetail.body_html) : '') ||
                selectedGmailDetail.snippet ||
                '';

            const formatted = [
                `Subjek: ${selectedGmailDetail.subject || '(Tanpa subjek)'}`,
                `Dari: ${selectedGmailDetail.from_raw || selectedGmailDetail.from_email}`,
                selectedGmailDetail.to ? `Ke: ${selectedGmailDetail.to}` : '',
                `Tanggal: ${selectedGmailDetail.date_full || selectedGmailDetail.date_short}`,
                '',
                bodyText,
            ]
                .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
                .join('\n');

            try {
                await navigator.clipboard.writeText(formatted);
                setCopiedMessage(true);
                toast.success('Pesan berhasil disalin ke clipboard.');
                setTimeout(() => setCopiedMessage(false), 2000);
            } catch {
                toast.error('Gagal menyalin pesan ke clipboard.');
            }

            return;
        }

        if (!isInbox && selectedEmail) {
            const formatted = [
                `Subjek: ${selectedEmail.subject || '(Tanpa subjek)'}`,
                `Ke: ${selectedEmail.to_name ? `${selectedEmail.to_name} <${selectedEmail.to_email}>` : selectedEmail.to_email}`,
                `Tanggal: ${selectedEmail.created_at}`,
                '',
                htmlToReadableText(selectedEmail.body),
            ].join('\n');

            try {
                await navigator.clipboard.writeText(formatted);
                setCopiedMessage(true);
                toast.success('Pesan berhasil disalin ke clipboard.');
                setTimeout(() => setCopiedMessage(false), 2000);
            } catch {
                toast.error('Gagal menyalin pesan ke clipboard.');
            }
        }
    };

    const handleDownloadImage = async (img: GmailImageItem) => {
        setDownloadingImageId(img.id);

        try {
            if (img.attachment_id || img.download_url.startsWith('/gmail/messages/')) {
                const a = document.createElement('a');
                a.href = img.download_url;
                a.download = img.filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                toast.success(`Mengunduh ${img.filename}...`);

                return;
            }

            if (img.download_url.startsWith('data:')) {
                const a = document.createElement('a');
                a.href = img.download_url;
                a.download = img.filename;
                document.body.appendChild(a);
                a.click();
                a.remove();

                return;
            }

            const res = await fetch(img.download_url);

            if (!res.ok) {
throw new Error('Fetch blocked');
}

            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = img.filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
            toast.success(`Berhasil mengunduh ${img.filename}`);
        } catch {
            // Fallback: open image in new tab if external server blocks CORS download
            window.open(img.url, '_blank', 'noopener,noreferrer');
            toast.info('Gambar dibuka di tab baru untuk disimpan.');
        } finally {
            setDownloadingImageId(null);
        }
    };

    const currentFolder = FOLDERS.find((f) => f.key === folder) || FOLDERS[0];

    const effectiveInboxCount = gmailCounts ? gmailCounts.inbox : counts.inbox;
    const effectiveUnreadCount = gmailCounts ? gmailCounts.unread : counts.unread;
    const listTotalCount = isInbox
        ? (activeGmailQuery.trim() ? gmailTotalEstimate : effectiveInboxCount)
        : emails.total;

    const hasSelection = isInbox ? Boolean(selectedGmailSummary) : Boolean(selectedEmail);

    return (
        <>
            <Head title="Email" />

            <TooltipProvider>
                <div className="flex flex-1 flex-col p-4 md:p-6">
                    {/* Main Content Card */}
                    <Card className="flex-1 overflow-hidden">
                        <div className="flex h-[calc(100vh-8.5rem)] min-h-[500px]">

                            {/* ── Folder Sidebar ─────────────────────────────── */}
                            <div className="hidden w-56 shrink-0 flex-col border-r md:flex min-h-0">
                                <div className="p-3">
                                    <Button
                                        onClick={() => setComposeOpen(true)}
                                        className="w-full gap-2 bg-red-600 text-white shadow-sm hover:bg-red-700"
                                    >
                                        <Pencil className="size-4" />
                                        Tulis Email
                                    </Button>
                                </div>

                                <nav className="flex-1 space-y-0.5 px-2">
                                    {FOLDERS.map(({ key, label, icon: Icon, countKey }) => {
                                        const rawCount = counts[countKey as keyof Counts];
                                        const count = key === 'inbox' && gmailConnected ? effectiveInboxCount : rawCount;
                                        const unreadForInbox = key === 'inbox' ? effectiveUnreadCount : 0;
                                        const isActive = folder === key;

                                        return (
                                            <button
                                                key={key}
                                                onClick={() => switchFolder(key)}
                                                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
                                                    isActive
                                                        ? 'bg-accent font-semibold text-accent-foreground'
                                                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                                                }`}
                                            >
                                                <span className="flex items-center gap-2.5">
                                                    <Icon className="size-4" />
                                                    {label}
                                                </span>

                                                {count > 0 && (
                                                    <Badge
                                                        variant={key === 'inbox' && unreadForInbox > 0 ? 'default' : 'secondary'}
                                                        className={`min-w-[22px] justify-center px-1.5 text-[10px] font-bold ${
                                                            key === 'inbox' && unreadForInbox > 0
                                                                ? 'bg-red-600 hover:bg-red-600'
                                                                : ''
                                                        }`}
                                                    >
                                                        {key === 'inbox' && unreadForInbox > 0 ? unreadForInbox : count}
                                                    </Badge>
                                                )}
                                            </button>
                                        );
                                    })}
                                </nav>

                                <Separator />

                                <div className="space-y-1.5 p-4">
                                    <p className="text-[11px] text-muted-foreground">
                                        {effectiveUnreadCount.toLocaleString('id-ID')} belum dibaca dari {effectiveInboxCount.toLocaleString('id-ID')} pesan
                                    </p>
                                    {gmailConnected && gmailEmail ? (
                                        <div className="space-y-1 text-[10px] text-muted-foreground">
                                            <p className="truncate font-medium text-foreground/80" title={gmailEmail}>
                                                {gmailEmail}
                                            </p>
                                            {canManageGmail && (
                                                <a
                                                    href="/gmail/connect"
                                                    className="inline-block text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                                                >
                                                    Hubungkan ulang
                                                </a>
                                            )}
                                        </div>
                                    ) : canManageGmail ? (
                                        <a
                                            href="/gmail/connect"
                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                                        >
                                            <Link2 className="size-3" />
                                            {gmailRequiresReconnect ? 'Hubungkan ulang Gmail' : 'Hubungkan Gmail Pusat'}
                                        </a>
                                    ) : (
                                        <p className="truncate text-[10px] text-muted-foreground" title={centralEmail}>
                                            Pusat: {centralEmail} (belum aktif)
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* ── Email List Panel ───────────────────────────── */}
                            <div
                                className={`${
                                    hasSelection ? 'hidden md:flex' : 'flex'
                                } w-full min-h-0 flex-col overflow-hidden border-r md:w-84 lg:w-96 md:shrink-0`}
                            >
                                {/* List Header */}
                                <div className="flex items-center justify-between px-4 py-3">
                                    <div className="min-w-0">
                                        <h2 className="text-sm font-semibold">{currentFolder.label}</h2>
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            {isInbox
                                                ? gmailConnected
                                                    ? `${listTotalCount.toLocaleString('id-ID')} pesan${gmailEmail ? ` · ${gmailEmail}` : ''}`
                                                    : 'Belum terhubung ke Gmail'
                                                : `${emails.total} pesan`}
                                        </p>
                                    </div>

                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="size-8 shrink-0"
                                                disabled={isInbox && gmailLoading}
                                                onClick={handleRefresh}
                                            >
                                                <RefreshCw className={`size-3.5 ${isInbox && gmailLoading ? 'animate-spin' : ''}`} />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>Refresh</TooltipContent>
                                    </Tooltip>
                                </div>

                                <Separator />

                                {/* Search Input */}
                                <div className="px-3 py-2.5 shrink-0">
                                    <div className="relative flex items-center gap-1.5">
                                        <div className="relative flex-1">
                                            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                            <Input
                                                type="text"
                                                value={search}
                                                onChange={(e) => setSearch(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                                                placeholder={isInbox ? 'Cari pengirim, subjek, isi email...' : 'Cari email...'}
                                                disabled={isInbox && !gmailConnected}
                                                className="h-8 pl-8 pr-7 text-xs"
                                            />
                                            {search && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearSearch}
                                                    aria-label="Hapus pencarian"
                                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                                >
                                                    <X className="size-3.5" />
                                                </button>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            disabled={(isInbox && (!gmailConnected || gmailLoading))}
                                            onClick={handleSearch}
                                            className="h-8 px-2.5 text-xs shrink-0 cursor-pointer"
                                        >
                                            Cari
                                        </Button>
                                    </div>
                                    {isInbox && activeGmailQuery && (
                                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                                            <span className="truncate">
                                                Filter: <span className="font-medium text-foreground">"{activeGmailQuery}"</span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleClearSearch}
                                                className="shrink-0 text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                                            >
                                                Reset
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <Separator />

                                {isInbox && gmailLoading && gmailMessages.length > 0 && (
                                    <div className="flex items-center gap-2 border-b bg-muted/30 px-4 py-1.5 text-[11px] text-muted-foreground shrink-0">
                                        <Loader2 className="size-3 animate-spin" />
                                        <span>Memperbarui daftar pesan...</span>
                                    </div>
                                )}

                                {/* Scrollable Emails */}
                                <ScrollArea className="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!w-full">
                                    {isInbox ? (
                                        !gmailConnected ? (
                                            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                                                <div className="rounded-full bg-muted p-4">
                                                    <Mail className="size-8 text-muted-foreground/50" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-medium">
                                                        {gmailRequiresReconnect ? 'Sesi Gmail pusat berakhir' : 'Inbox pusat belum terhubung'}
                                                    </p>
                                                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                                                        {gmailError ||
                                                            (canManageGmail
                                                                ? `Hubungkan akun Gmail pusat (${centralEmail}) untuk menampilkan kotak masuk di BarayaNews.`
                                                                : `Kotak masuk pusat (${centralEmail}) belum dihubungkan oleh administrator.`)}
                                                    </p>
                                                </div>
                                                {canManageGmail ? (
                                                    <Button
                                                        asChild
                                                        size="sm"
                                                        className="mt-1 gap-2 bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                                                    >
                                                        <a href="/gmail/connect">
                                                            <Link2 className="size-3.5" />
                                                            {gmailRequiresReconnect ? 'Hubungkan Ulang Gmail' : 'Hubungkan Gmail Pusat'}
                                                        </a>
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={handleRefresh}
                                                        className="mt-1 gap-2 cursor-pointer"
                                                    >
                                                        <RefreshCw className="size-3.5" />
                                                        Muat Ulang Status
                                                    </Button>
                                                )}
                                            </div>
                                        ) : gmailLoading && gmailMessages.length === 0 ? (
                                            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                                                <Loader2 className="size-7 animate-spin text-muted-foreground/60" />
                                                <p className="text-xs text-muted-foreground">Memuat kotak masuk Gmail...</p>
                                            </div>
                                        ) : gmailError ? (
                                            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                                                <div className="rounded-full bg-destructive/10 p-4">
                                                    <AlertCircle className="size-7 text-destructive" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-medium">Gagal memuat email</p>
                                                    <p className="mt-1 text-xs text-muted-foreground">{gmailError}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Button variant="outline" size="sm" onClick={handleRefresh} className="cursor-pointer">
                                                        Coba Lagi
                                                    </Button>
                                                    {canManageGmail && (
                                                        <Button
                                                            asChild
                                                            size="sm"
                                                            className="bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                                                        >
                                                            <a href="/gmail/connect">Hubungkan Ulang</a>
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        ) : gmailMessages.length === 0 ? (
                                            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                                                <div className="rounded-full bg-muted p-4">
                                                    <Mail className="size-8 text-muted-foreground/50" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-medium">Tidak ada email</p>
                                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                                        {activeGmailQuery
                                                            ? `Tidak ditemukan hasil untuk "${activeGmailQuery}"`
                                                            : 'Kotak masuk Gmail kosong'}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="divide-y">
                                                {gmailMessages.map((msg) => {
                                                    const isSelected = selectedGmailSummary?.id === msg.id;

                                                    return (
                                                        <button
                                                            key={msg.id}
                                                            onClick={() => void fetchGmailDetail(msg)}
                                                            className={`group relative flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/60 cursor-pointer ${
                                                                isSelected
                                                                    ? 'bg-accent border-l-2 border-l-red-600'
                                                                    : !msg.is_read
                                                                        ? 'bg-blue-50/40 dark:bg-blue-950/20'
                                                                        : ''
                                                            }`}
                                                        >
                                                            {!msg.is_read && (
                                                                <span
                                                                    title="Belum dibaca"
                                                                    className="absolute left-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-blue-500"
                                                                />
                                                            )}

                                                            {/* Avatar */}
                                                            <div
                                                                className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${avatarColor(
                                                                    msg.from_email || msg.from_name || msg.id,
                                                                )}`}
                                                            >
                                                                {getInitials(msg.from_name, msg.from_email)}
                                                            </div>

                                                            {/* Summary Content */}
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <p
                                                                        className={`truncate text-sm ${
                                                                            !msg.is_read
                                                                                ? 'font-semibold text-foreground'
                                                                                : 'font-medium text-muted-foreground'
                                                                        }`}
                                                                    >
                                                                        {msg.from_name || msg.from_email || '(Tanpa pengirim)'}
                                                                    </p>

                                                                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                                                                        {msg.is_read && (
                                                                            <span title="Sudah dibaca">
                                                                                <CheckCheck className="size-3 text-emerald-500" />
                                                                            </span>
                                                                        )}
                                                                        <span>{msg.date_short}</span>
                                                                    </span>
                                                                </div>

                                                                <p
                                                                    className={`mt-0.5 truncate text-xs ${
                                                                        !msg.is_read ? 'font-medium text-foreground' : 'text-muted-foreground'
                                                                    }`}
                                                                >
                                                                    {msg.subject || '(Tanpa subjek)'}
                                                                </p>

                                                                <p className="mt-0.5 truncate text-[11px] text-muted-foreground/60">
                                                                    {msg.snippet}
                                                                </p>
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )
                                    ) : emails.data.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                                            <div className="rounded-full bg-muted p-4">
                                                <Mail className="size-8 text-muted-foreground/50" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-medium">Tidak ada email</p>
                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    Folder {currentFolder.label.toLowerCase()} kosong
                                                </p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="divide-y">
                                            {emails.data.map((email) => (
                                                <button
                                                    key={email.id}
                                                    onClick={() => handleMarkRead(email)}
                                                    className={`group relative flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/60 ${
                                                        selectedEmail?.id === email.id ? 'bg-accent' : ''
                                                    } ${!email.is_read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}`}
                                                >
                                                    {!email.is_read && (
                                                        <span className="absolute left-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-blue-500" />
                                                    )}

                                                    {/* Avatar */}
                                                    <div
                                                        className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${avatarColor(
                                                            email.to_email,
                                                        )}`}
                                                    >
                                                        {getInitials(email.to_name, email.to_email)}
                                                    </div>

                                                    {/* Summary Content */}
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <p
                                                                className={`truncate text-sm ${
                                                                    !email.is_read
                                                                        ? 'font-semibold'
                                                                        : 'font-medium text-muted-foreground'
                                                                }`}
                                                            >
                                                                {email.to_name || email.to_email}
                                                            </p>

                                                            <span className="shrink-0 text-[10px] text-muted-foreground">
                                                                {email.created_at?.split(',')[0]}
                                                            </span>
                                                        </div>

                                                        <p
                                                            className={`mt-0.5 truncate text-xs ${
                                                                !email.is_read ? 'font-medium' : 'text-muted-foreground'
                                                            }`}
                                                        >
                                                            {email.subject || '(Tanpa subjek)'}
                                                        </p>

                                                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground/60">
                                                            {stripHtml(email.body).substring(0, 70)}
                                                        </p>
                                                    </div>

                                                    {/* Quick Actions on Hover */}
                                                    <div className="absolute right-2 top-2 hidden items-center gap-0.5 rounded-md border bg-background p-0.5 shadow-sm group-hover:flex">
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <button
                                                                    onClick={(e) => handleStar(e, email)}
                                                                    className="rounded p-1 hover:bg-muted"
                                                                >
                                                                    <Star
                                                                        className={`size-3.5 ${
                                                                            email.is_starred
                                                                                ? 'fill-amber-400 text-amber-400'
                                                                                : 'text-muted-foreground'
                                                                        }`}
                                                                    />
                                                                </button>
                                                            </TooltipTrigger>
                                                            <TooltipContent side="bottom">
                                                                {email.is_starred ? 'Hapus bintang' : 'Beri bintang'}
                                                            </TooltipContent>
                                                        </Tooltip>

                                                        {folder === 'trash' ? (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <button
                                                                        onClick={(e) => handleRestore(e, email.id)}
                                                                        className="rounded p-1 hover:bg-muted"
                                                                    >
                                                                        <RotateCcw className="size-3.5 text-emerald-600" />
                                                                    </button>
                                                                </TooltipTrigger>
                                                                <TooltipContent side="bottom">Pulihkan</TooltipContent>
                                                            </Tooltip>
                                                        ) : (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <button
                                                                        onClick={(e) => handleDelete(e, email.id)}
                                                                        className="rounded p-1 hover:bg-muted"
                                                                    >
                                                                        <Trash2 className="size-3.5 text-destructive" />
                                                                    </button>
                                                                </TooltipTrigger>
                                                                <TooltipContent side="bottom">Hapus</TooltipContent>
                                                            </Tooltip>
                                                        )}
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </ScrollArea>

                                {/* Pagination */}
                                {isInbox ? (
                                    gmailConnected && (currentPageIdx > 0 || Boolean(nextPageToken)) && (
                                        <>
                                            <Separator />
                                            <div className="flex items-center justify-between px-4 py-2">
                                                <span className="text-[11px] text-muted-foreground">
                                                    Hal {currentPageIdx + 1}
                                                </span>
                                                <div className="flex gap-1">
                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="size-7"
                                                        disabled={currentPageIdx <= 0 || gmailLoading}
                                                        onClick={handleGmailPrevPage}
                                                        aria-label="Halaman sebelumnya"
                                                    >
                                                        <ChevronLeft className="size-3.5" />
                                                    </Button>

                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="size-7"
                                                        disabled={!nextPageToken || gmailLoading}
                                                        onClick={handleGmailNextPage}
                                                        aria-label="Halaman berikutnya"
                                                    >
                                                        <ChevronRight className="size-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        </>
                                    )
                                ) : (
                                    emails.last_page > 1 && (
                                        <>
                                            <Separator />
                                            <div className="flex items-center justify-between px-4 py-2">
                                                <span className="text-[11px] text-muted-foreground">
                                                    Hal {emails.current_page}/{emails.last_page}
                                                </span>
                                                <div className="flex gap-1">
                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="size-7"
                                                        disabled={emails.current_page === 1}
                                                        onClick={() =>
                                                            router.get('/email', { folder, page: emails.current_page - 1 })
                                                        }
                                                    >
                                                        <ChevronLeft className="size-3.5" />
                                                    </Button>

                                                    <Button
                                                        variant="outline"
                                                        size="icon"
                                                        className="size-7"
                                                        disabled={emails.current_page === emails.last_page}
                                                        onClick={() =>
                                                            router.get('/email', { folder, page: emails.current_page + 1 })
                                                        }
                                                    >
                                                        <ChevronRight className="size-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        </>
                                    )
                                )}
                            </div>

                            {/* ── Email Detail View ──────────────────────────── */}
                            <div
                                className={`${
                                    hasSelection ? 'flex' : 'hidden md:flex'
                                } min-w-0 min-h-0 flex-1 flex-col overflow-hidden`}
                            >
                                {isInbox ? (
                                    selectedGmailSummary ? (
                                        <>
                                            {/* Detail Header Toolbar */}
                                            <div className="flex items-center gap-1.5 px-4 py-2.5">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="gap-1.5 text-xs"
                                                    onClick={() => {
                                                        setSelectedGmailSummary(null);
                                                        setSelectedGmailDetail(null);
                                                        setDetailError(null);
                                                    }}
                                                >
                                                    <ChevronLeft className="size-3.5" />
                                                    Kembali
                                                </Button>

                                                <div className="flex-1" />

                                                {selectedGmailDetail && (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-7 gap-1.5 text-xs cursor-pointer"
                                                        onClick={() => void handleCopyMessage()}
                                                    >
                                                        {copiedMessage ? (
                                                            <Check className="size-3.5 text-emerald-600" />
                                                        ) : (
                                                            <Copy className="size-3.5" />
                                                        )}
                                                        {copiedMessage ? 'Tersalin' : 'Salin Pesan'}
                                                    </Button>
                                                )}

                                                <Badge variant="secondary" className="text-[10px] font-medium">
                                                    Gmail Read-Only
                                                </Badge>
                                            </div>

                                            <Separator />

                                            {/* Body Reader */}
                                            <ScrollArea className="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!w-full">
                                                {detailLoading ? (
                                                    <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
                                                        <Loader2 className="size-7 animate-spin text-muted-foreground/60" />
                                                        <p className="text-xs text-muted-foreground">Memuat isi email...</p>
                                                    </div>
                                                ) : detailError ? (
                                                    <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
                                                        <div className="rounded-full bg-destructive/10 p-4">
                                                            <AlertCircle className="size-7 text-destructive" />
                                                        </div>
                                                        <div>
                                                            <p className="text-sm font-medium">Gagal membaca email</p>
                                                            <p className="mt-1 text-xs text-muted-foreground">{detailError}</p>
                                                        </div>
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => void fetchGmailDetail(selectedGmailSummary)}
                                                        >
                                                            Coba Lagi
                                                        </Button>
                                                    </div>
                                                ) : selectedGmailDetail ? (
                                                    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-6 select-text">
                                                        <h1 className="text-xl font-bold tracking-tight select-text">
                                                            {selectedGmailDetail.subject || '(Tanpa subjek)'}
                                                        </h1>

                                                        <div className="mt-5 flex items-start gap-3">
                                                            <div
                                                                className={`flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${avatarColor(
                                                                    selectedGmailDetail.from_email ||
                                                                        selectedGmailDetail.from_name ||
                                                                        selectedGmailDetail.id,
                                                                )}`}
                                                            >
                                                                {getInitials(
                                                                    selectedGmailDetail.from_name,
                                                                    selectedGmailDetail.from_email,
                                                                )}
                                                            </div>

                                                            <div className="min-w-0 flex-1 select-text">
                                                                <div className="flex items-baseline gap-2 flex-wrap">
                                                                    <p className="text-sm font-semibold">
                                                                        {selectedGmailDetail.from_name ||
                                                                            selectedGmailDetail.from_email}
                                                                    </p>
                                                                    {selectedGmailDetail.from_name &&
                                                                        selectedGmailDetail.from_email && (
                                                                            <span className="text-xs text-muted-foreground">
                                                                                &lt;{selectedGmailDetail.from_email}&gt;
                                                                            </span>
                                                                        )}
                                                                </div>

                                                                {selectedGmailDetail.to && (
                                                                    <p className="text-xs text-muted-foreground break-all">
                                                                        Ke: {selectedGmailDetail.to}
                                                                    </p>
                                                                )}
                                                                {selectedGmailDetail.cc && (
                                                                    <p className="text-xs text-muted-foreground break-all">
                                                                        CC: {selectedGmailDetail.cc}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            <p className="shrink-0 text-xs text-muted-foreground">
                                                                {selectedGmailDetail.date_full || selectedGmailDetail.date_short}
                                                            </p>
                                                        </div>

                                                        <Separator className="my-5" />

                                                        {sanitizedGmailBody ? (
                                                            <EmailHtmlViewer html={sanitizedGmailBody} />
                                                        ) : (
                                                            <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground select-text rounded-lg border bg-card p-5">
                                                                {selectedGmailDetail.body_text || selectedGmailDetail.snippet || '(Email tidak memiliki konten teks)'}
                                                            </div>
                                                        )}

                                                        {downloadableImages.length > 0 && (
                                                            <div className="mt-6 space-y-3 rounded-lg border bg-muted/20 p-4">
                                                                <div className="flex items-center justify-between">
                                                                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                                                                        <ImageIcon className="size-4 text-muted-foreground" />
                                                                        <span>Gambar dalam Pesan ({downloadableImages.length})</span>
                                                                    </div>
                                                                </div>

                                                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                                    {downloadableImages.map((img) => (
                                                                        <div
                                                                            key={img.id}
                                                                            className="flex items-center gap-3 rounded-lg border bg-background p-2.5 shadow-2xs"
                                                                        >
                                                                            <a
                                                                                href={img.url}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className="size-14 shrink-0 overflow-hidden rounded-md border bg-muted/40 flex items-center justify-center"
                                                                            >
                                                                                <img
                                                                                    src={img.url}
                                                                                    alt={img.filename}
                                                                                    className="h-full w-full object-cover"
                                                                                />
                                                                            </a>

                                                                            <div className="min-w-0 flex-1">
                                                                                <p className="truncate text-xs font-medium text-foreground" title={img.filename}>
                                                                                    {img.filename}
                                                                                </p>
                                                                                <p className="text-[10px] text-muted-foreground">
                                                                                    {img.size > 0 ? formatBytes(img.size) : (img.is_inline ? 'Gambar inline' : 'Lampiran gambar')}
                                                                                </p>
                                                                            </div>

                                                                            <Button
                                                                                type="button"
                                                                                variant="outline"
                                                                                size="sm"
                                                                                disabled={downloadingImageId === img.id}
                                                                                onClick={() => void handleDownloadImage(img)}
                                                                                className="h-8 shrink-0 gap-1.5 px-2.5 text-xs cursor-pointer"
                                                                            >
                                                                                {downloadingImageId === img.id ? (
                                                                                    <Loader2 className="size-3.5 animate-spin" />
                                                                                ) : (
                                                                                    <Download className="size-3.5" />
                                                                                )}
                                                                                Download
                                                                            </Button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : null}
                                            </ScrollArea>
                                        </>
                                    ) : (
                                        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
                                            <div className="rounded-full bg-muted p-5">
                                                <MailOpen className="size-10 text-muted-foreground/40" />
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-semibold">
                                                    {gmailConnected
                                                        ? 'Pilih email untuk dibaca'
                                                        : 'Kotak Masuk Pusat BarayaNews'}
                                                </h3>
                                                <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                                                    {gmailConnected
                                                        ? 'Pilih email dari daftar di sebelah kiri untuk melihat isinya'
                                                        : canManageGmail
                                                            ? `Hubungkan akun Gmail resmi (${centralEmail}) melalui Google OAuth untuk mengaktifkan kotak masuk bersama.`
                                                            : `Kotak masuk pusat (${centralEmail}) belum dihubungkan. Hubungi administrator untuk mengaktifkan koneksi Gmail.`}
                                                </p>
                                            </div>
                                            {gmailConnected ? (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="gap-2"
                                                    onClick={() => setComposeOpen(true)}
                                                >
                                                    <Pencil className="size-3.5" />
                                                    Tulis Email Baru
                                                </Button>
                                            ) : canManageGmail ? (
                                                <Button
                                                    asChild
                                                    size="sm"
                                                    className="gap-2 bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                                                >
                                                    <a href="/gmail/connect">
                                                        <Link2 className="size-3.5" />
                                                        {gmailRequiresReconnect ? 'Hubungkan Ulang Gmail' : 'Hubungkan Gmail Pusat'}
                                                    </a>
                                                </Button>
                                            ) : (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="gap-2 cursor-pointer"
                                                    onClick={handleRefresh}
                                                >
                                                    <RefreshCw className="size-3.5" />
                                                    Muat Ulang Status
                                                </Button>
                                            )}
                                        </div>
                                    )
                                ) : selectedEmail ? (
                                    <>
                                        {/* Detail Header Toolbar */}
                                        <div className="flex items-center gap-1.5 px-4 py-2.5">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="gap-1.5 text-xs"
                                                onClick={() => setSelectedEmail(null)}
                                            >
                                                <ChevronLeft className="size-3.5" />
                                                Kembali
                                            </Button>

                                            <div className="flex-1" />

                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <Button variant="ghost" size="icon" className="size-8">
                                                        <Reply className="size-4" />
                                                    </Button>
                                                </TooltipTrigger>
                                                <TooltipContent>Balas</TooltipContent>
                                            </Tooltip>

                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <Button variant="ghost" size="icon" className="size-8">
                                                        <Forward className="size-4" />
                                                    </Button>
                                                </TooltipTrigger>
                                                <TooltipContent>Teruskan</TooltipContent>
                                            </Tooltip>

                                            <Separator orientation="vertical" className="mx-1 h-5" />

                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-8"
                                                        onClick={(e) => handleStar(e, selectedEmail)}
                                                    >
                                                        <Star
                                                            className={`size-4 ${
                                                                selectedEmail.is_starred ? 'fill-amber-400 text-amber-400' : ''
                                                            }`}
                                                        />
                                                    </Button>
                                                </TooltipTrigger>
                                                <TooltipContent>
                                                    {selectedEmail.is_starred ? 'Hapus bintang' : 'Beri bintang'}
                                                </TooltipContent>
                                            </Tooltip>

                                            {folder === 'trash' ? (
                                                <>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="size-8 text-emerald-600"
                                                                onClick={() => handleRestore(null, selectedEmail.id)}
                                                            >
                                                                <RotateCcw className="size-4" />
                                                            </Button>
                                                        </TooltipTrigger>
                                                        <TooltipContent>Pulihkan</TooltipContent>
                                                    </Tooltip>

                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="size-8 text-destructive"
                                                                onClick={() => handleForceDelete(selectedEmail.id)}
                                                            >
                                                                <Trash2 className="size-4" />
                                                            </Button>
                                                        </TooltipTrigger>
                                                        <TooltipContent>Hapus permanen</TooltipContent>
                                                    </Tooltip>
                                                </>
                                            ) : (
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="size-8 text-destructive"
                                                            onClick={(e) => handleDelete(e, selectedEmail.id)}
                                                        >
                                                            <Trash2 className="size-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent>Hapus</TooltipContent>
                                                </Tooltip>
                                            )}
                                        </div>

                                        <Separator />

                                        {/* Body Reader */}
                                        <ScrollArea className="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!w-full">
                                            <div className="mx-auto max-w-3xl px-6 py-6">
                                                <h1 className="text-xl font-bold tracking-tight">
                                                    {selectedEmail.subject || '(Tanpa subjek)'}
                                                </h1>

                                                <div className="mt-5 flex items-start gap-3">
                                                    <div
                                                        className={`flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${avatarColor(
                                                            selectedEmail.to_email,
                                                        )}`}
                                                    >
                                                        {getInitials(selectedEmail.to_name, selectedEmail.to_email)}
                                                    </div>

                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-baseline gap-2">
                                                            <p className="text-sm font-semibold">
                                                                {selectedEmail.to_name || selectedEmail.to_email}
                                                            </p>
                                                            <Badge
                                                                variant={
                                                                    STATUS_MAP[selectedEmail.status]?.variant ||
                                                                    'secondary'
                                                                }
                                                                className="text-[10px]"
                                                            >
                                                                {STATUS_MAP[selectedEmail.status]?.label ||
                                                                    selectedEmail.status}
                                                            </Badge>
                                                        </div>

                                                        <p className="text-xs text-muted-foreground">
                                                            Ke: {selectedEmail.to_email}
                                                        </p>
                                                        {selectedEmail.cc && (
                                                            <p className="text-xs text-muted-foreground">
                                                                CC: {selectedEmail.cc}
                                                            </p>
                                                        )}
                                                    </div>

                                                    <p className="shrink-0 text-xs text-muted-foreground">
                                                        {selectedEmail.created_at}
                                                    </p>
                                                </div>

                                                <Separator className="my-5" />

                                                <div
                                                    className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed whitespace-pre-wrap"
                                                    dangerouslySetInnerHTML={{ __html: sanitizedLocalBody }}
                                                />
                                            </div>
                                        </ScrollArea>
                                    </>
                                ) : (
                                    <div className="flex flex-1 flex-col items-center justify-center gap-4">
                                        <div className="rounded-full bg-muted p-5">
                                            <MailOpen className="size-10 text-muted-foreground/40" />
                                        </div>
                                        <div className="text-center">
                                            <h3 className="text-sm font-semibold">Pilih email untuk dibaca</h3>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                Pilih email dari daftar di sebelah kiri untuk melihat isinya
                                            </p>
                                        </div>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="gap-2"
                                            onClick={() => setComposeOpen(true)}
                                        >
                                            <Pencil className="size-3.5" />
                                            Tulis Email Baru
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </Card>
                </div>
            </TooltipProvider>

            {/* ── Compose Modal Dialog ──────────────────────────────────────── */}
            <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
                <DialogContent className="max-w-2xl gap-0 p-0 overflow-hidden">
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle>Tulis Email Baru</DialogTitle>
                        <DialogDescription>
                            Kirim email atau simpan sebagai draf untuk nanti
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-0 divide-y">
                        <div className="flex items-center gap-3 px-6 py-3">
                            <Label className="w-12 shrink-0 text-xs text-muted-foreground">Kepada</Label>
                            <Input
                                type="email"
                                value={data.to_email}
                                onChange={(e) => setData('to_email', e.target.value)}
                                placeholder="email@contoh.com"
                                className="h-8 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
                            />
                        </div>
                        {errors.to_email && (
                            <p className="px-6 py-1 text-xs text-destructive">{errors.to_email}</p>
                        )}

                        <div className="flex items-center gap-3 px-6 py-3">
                            <Label className="w-12 shrink-0 text-xs text-muted-foreground">Nama</Label>
                            <Input
                                type="text"
                                value={data.to_name}
                                onChange={(e) => setData('to_name', e.target.value)}
                                placeholder="Nama penerima (opsional)"
                                className="h-8 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
                            />
                        </div>

                        <div className="flex items-center gap-3 px-6 py-3">
                            <Label className="w-12 shrink-0 text-xs text-muted-foreground">CC</Label>
                            <Input
                                type="text"
                                value={data.cc}
                                onChange={(e) => setData('cc', e.target.value)}
                                placeholder="cc@contoh.com (opsional)"
                                className="h-8 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
                            />
                        </div>

                        <div className="flex items-center gap-3 px-6 py-3">
                            <Label className="w-12 shrink-0 text-xs text-muted-foreground">Subjek</Label>
                            <Input
                                type="text"
                                value={data.subject}
                                onChange={(e) => setData('subject', e.target.value)}
                                placeholder="Subjek email"
                                className="h-8 border-0 bg-transparent p-0 text-sm font-medium shadow-none focus-visible:ring-0"
                            />
                        </div>
                        {errors.subject && (
                            <p className="px-6 py-1 text-xs text-destructive">{errors.subject}</p>
                        )}

                        <div className="px-6 py-4">
                            <Textarea
                                value={data.body}
                                onChange={(e) => setData('body', e.target.value)}
                                placeholder="Tulis isi email di sini..."
                                rows={12}
                                className="resize-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
                            />
                            {errors.body && (
                                <p className="mt-1 text-xs text-destructive">{errors.body}</p>
                            )}
                        </div>
                    </div>

                    <DialogFooter className="flex-row items-center justify-between border-t bg-muted/40 px-6 py-3">
                        <div className="flex gap-2">
                            <Button
                                onClick={() => submitCompose('send')}
                                disabled={processing}
                                className="gap-2 bg-red-600 text-white hover:bg-red-700"
                            >
                                {processing ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : (
                                    <Send className="size-4" />
                                )}
                                Kirim
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => submitCompose('draft')}
                                disabled={processing}
                                className="gap-2"
                            >
                                <FileText className="size-4" />
                                Simpan Draf
                            </Button>
                        </div>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => {
                                reset();
                                setComposeOpen(false);
                            }}
                        >
                            <Trash2 className="size-4" />
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

EmailIndex.layout = {
    breadcrumbs,
};
