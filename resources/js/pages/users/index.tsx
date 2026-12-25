import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Eye,
    EyeOff,
    Pencil,
    Plus,
    Save,
    Search,
    Shield,
    Trash2,
    User,
    UserCheck,
    Users,
    X,
} from 'lucide-react';
import { useState } from 'react';
import InputError from '@/components/input-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { PaginationNav } from '@/components/ui/pagination-nav';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import type { Auth } from '@/types';

interface Role {
    id: number;
    name: string;
}

interface UserItem {
    id: number;
    name: string;
    email: string;
    created_at: string;
    roles: Role[];
}

interface PaginatedUsers {
    data: UserItem[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    links: { url: string | null; label: string; active: boolean }[];
}

interface PageProps {
    auth: Auth;
    users: PaginatedUsers;
    roles: Role[];
    filters: { search?: string; role?: string } | [];
    flash?: { success?: string; error?: string };
    [key: string]: unknown;
}

const ROLE_DESC: Record<string, string> = {
    'Super Admin': 'Akses penuh ke seluruh sistem.',
    Editor: 'Kelola & publikasikan semua berita.',
    Writer: 'Buat & edit berita sendiri saja.',
    Subscriber: 'Hanya dapat melihat konten.',
};

function getInitials(name: string) {
    return name
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
}

interface UserFormValues {
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    roles: string[];
}

interface UserFormFieldsProps {
    idPrefix: string;
    data: UserFormValues;
    errors: Partial<Record<keyof UserFormValues, string>>;
    roles: Role[];
    isEdit?: boolean;
    showPass: boolean;
    showConfirm: boolean;
    onToggleShowPass: () => void;
    onToggleShowConfirm: () => void;
    onChangeField: (field: 'name' | 'email' | 'password' | 'password_confirmation', value: string) => void;
    onToggleRole: (roleName: string) => void;
}

function UserFormFields({
    idPrefix,
    data,
    errors,
    roles,
    isEdit = false,
    showPass,
    showConfirm,
    onToggleShowPass,
    onToggleShowConfirm,
    onChangeField,
    onToggleRole,
}: UserFormFieldsProps) {
    return (
        <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-name`}>
                        Nama Lengkap <span className="text-destructive">*</span>
                    </Label>
                    <Input
                        id={`${idPrefix}-name`}
                        placeholder="Nama lengkap"
                        value={data.name}
                        onChange={(e) => onChangeField('name', e.target.value)}
                        autoComplete="off"
                    />
                    <InputError message={errors.name} />
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-email`}>
                        Email <span className="text-destructive">*</span>
                    </Label>
                    <Input
                        id={`${idPrefix}-email`}
                        type="email"
                        placeholder="contoh@email.com"
                        value={data.email}
                        onChange={(e) => onChangeField('email', e.target.value)}
                        autoComplete="off"
                    />
                    <InputError message={errors.email} />
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-password`}>
                        {isEdit ? (
                            <>
                                Password Baru{' '}
                                <span className="ml-1 text-[10px] font-normal text-muted-foreground">(opsional)</span>
                            </>
                        ) : (
                            <>
                                Password <span className="text-destructive">*</span>
                            </>
                        )}
                    </Label>
                    <div className="relative">
                        <Input
                            id={`${idPrefix}-password`}
                            type={showPass ? 'text' : 'password'}
                            placeholder={isEdit ? 'Biarkan kosong jika tidak diubah' : 'Min. 8 karakter'}
                            value={data.password}
                            onChange={(e) => onChangeField('password', e.target.value)}
                        />
                        <button
                            type="button"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground/85"
                            onClick={onToggleShowPass}
                        >
                            {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                    </div>
                    <InputError message={errors.password} />
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-password-confirmation`}>
                        Konfirmasi Password {!isEdit && <span className="text-destructive">*</span>}
                    </Label>
                    <div className="relative">
                        <Input
                            id={`${idPrefix}-password-confirmation`}
                            type={showConfirm ? 'text' : 'password'}
                            placeholder={isEdit ? 'Ulangi password baru' : 'Ulangi password'}
                            value={data.password_confirmation}
                            onChange={(e) => onChangeField('password_confirmation', e.target.value)}
                        />
                        <button
                            type="button"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground/85"
                            onClick={onToggleShowConfirm}
                        >
                            {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                    </div>
                </div>
            </div>

            <div className="space-y-2">
                <Label>
                    Hak Akses (Role) <span className="text-destructive">*</span>
                </Label>
                <div className="grid max-h-48 grid-cols-1 gap-3 overflow-y-auto rounded-xl border bg-muted/10 p-1.5 sm:grid-cols-2">
                    {roles.map((r) => {
                        const selected = data.roles.includes(r.name);
                        return (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => onToggleRole(r.name)}
                                className={`flex items-start gap-2.5 rounded-xl border bg-card p-3.5 text-left transition-all ${
                                    selected
                                        ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                                        : 'border-border hover:border-primary/40 hover:bg-muted/30'
                                }`}
                            >
                                <div
                                    className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                        selected ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                                    }`}
                                >
                                    {selected && (
                                        <span className="text-[9px] font-black text-primary-foreground">✓</span>
                                    )}
                                </div>
                                <div>
                                    <p className="text-xs font-semibold">{r.name}</p>
                                    <p className="mt-0.5 text-[10px] leading-normal text-muted-foreground">
                                        {ROLE_DESC[r.name] ?? 'Role kustom'}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>
                <InputError message={errors.roles} />
            </div>
        </>
    );
}

export default function UsersIndex({ users, roles, filters: rawFilters, flash }: PageProps) {
    const { auth } = usePage<PageProps>().props;
    const filters = Array.isArray(rawFilters) ? {} : (rawFilters ?? {});

    const [search, setSearch] = useState(filters.search ?? '');
    const [role, setRole] = useState(filters.role ?? 'all');
    const [deleteTarget, setDeleteTarget] = useState<UserItem | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [editTarget, setEditTarget] = useState<UserItem | null>(null);
    const [showPass, setShowPass] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [showEditPass, setShowEditPass] = useState(false);
    const [showEditConfirm, setShowEditConfirm] = useState(false);

    const { data, setData, post, processing, errors, reset, clearErrors } = useForm<UserFormValues>({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
        roles: [],
    });

    const editForm = useForm<UserFormValues>({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
        roles: [],
    });

    const buildQuery = (s = search, r = role, page?: number) => {
        const query: Record<string, string | number> = {};
        if (s.trim()) query.search = s.trim();
        if (r && r !== 'all') query.role = r;
        if (page && page > 1) query.page = page;
        return query;
    };

    const applyFilter = (s = search, r = role) => {
        router.get('/users', buildQuery(s, r), {
            preserveState: true,
            replace: true,
        });
    };

    const handlePageChange = (page: number) => {
        router.get(
            '/users',
            buildQuery(filters.search ?? search, filters.role ?? role, page),
            {
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    const toggleRole = (name: string) => {
        setData(
            'roles',
            data.roles.includes(name)
                ? data.roles.filter((r) => r !== name)
                : [...data.roles, name],
        );
    };

    const toggleEditRole = (name: string) => {
        editForm.setData(
            'roles',
            editForm.data.roles.includes(name)
                ? editForm.data.roles.filter((r) => r !== name)
                : [...editForm.data.roles, name],
        );
    };

    const openEditModal = (user: UserItem) => {
        editForm.clearErrors();
        editForm.setData({
            name: user.name,
            email: user.email,
            password: '',
            password_confirmation: '',
            roles: user.roles.map((r) => r.name),
        });
        setShowEditPass(false);
        setShowEditConfirm(false);
        setEditTarget(user);
    };

    const closeEditModal = () => {
        setEditTarget(null);
        editForm.reset();
        editForm.clearErrors();
    };

    const submitCreate = (e: React.FormEvent) => {
        e.preventDefault();
        post('/users', {
            preserveScroll: true,
            onSuccess: () => {
                setCreateOpen(false);
                reset();
                clearErrors();
            },
        });
    };

    const submitEdit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!editTarget) return;
        editForm.put(`/users/${editTarget.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                closeEditModal();
            },
        });
    };

    const handleDelete = () => {
        if (!deleteTarget) return;
        router.delete(`/users/${deleteTarget.id}`, {
            preserveScroll: true,
            onSuccess: () => setDeleteTarget(null),
        });
    };

    const isSelf = (user: UserItem) => user.id === auth.user.id;
    const hasActiveFilters = Boolean(search.trim() || role !== 'all');

    return (
        <>
            <Head title="Manajemen User" />

            <div className="flex flex-col gap-5 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                            Manajemen User
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Kelola akun pengguna dan peran akses dalam sistem.
                        </p>
                    </div>

                    <Button onClick={() => setCreateOpen(true)} size="sm" className="gap-1.5 self-start sm:self-auto">
                        <Plus className="size-4" />
                        Tambah User
                    </Button>
                </div>

                {/* Flash Message */}
                {flash?.success && (
                    <div className="flex items-center gap-2.5 rounded-lg border bg-card px-4 py-3 text-sm text-foreground">
                        <UserCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{flash.success}</span>
                    </div>
                )}
                {flash?.error && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>{flash.error}</span>
                    </div>
                )}

                {/* Unified Clean Table Card */}
                <Card className="overflow-hidden py-0 shadow-2xs">
                    {/* Toolbar */}
                    <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                            <div className="relative w-full sm:w-64">
                                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    placeholder="Cari nama atau email..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && applyFilter()}
                                    className="h-9 pl-9 pr-8"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch('');
                                            applyFilter('', role);
                                        }}
                                        aria-label="Hapus pencarian"
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        <X className="size-3.5" />
                                    </button>
                                )}
                            </div>

                            <Select
                                value={role}
                                onValueChange={(v) => {
                                    setRole(v);
                                    applyFilter(search, v);
                                }}
                            >
                                <SelectTrigger className="h-9 w-full sm:w-44">
                                    <SelectValue placeholder="Semua Role" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Semua Role</SelectItem>
                                    {roles.map((r) => (
                                        <SelectItem key={r.id} value={r.name}>
                                            {r.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Button variant="secondary" size="sm" onClick={() => applyFilter()} className="h-9 px-3.5">
                                Cari
                            </Button>

                            {hasActiveFilters && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-9 gap-1 text-muted-foreground"
                                    onClick={() => {
                                        setSearch('');
                                        setRole('all');
                                        applyFilter('', 'all');
                                    }}
                                >
                                    <X className="size-3.5" />
                                    Reset
                                </Button>
                            )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                                <Users className="size-3.5 text-muted-foreground" />
                                {users.total.toLocaleString('id-ID')} pengguna
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                                <Shield className="size-3.5 text-muted-foreground" />
                                {roles.length} role
                            </span>
                        </div>
                    </div>

                    <CardContent className="p-0">
                        {users.data.length === 0 ? (
                            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                                <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                                    <Users className="size-5 text-muted-foreground" />
                                </div>
                                <p className="text-sm font-medium">Tidak ada pengguna ditemukan</p>
                                <p className="text-xs text-muted-foreground">
                                    Coba ubah kata kunci pencarian atau filter role.
                                </p>
                            </div>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                                        <TableHead className="pl-4">Pengguna</TableHead>
                                        <TableHead className="hidden sm:table-cell">Email</TableHead>
                                        <TableHead>Role</TableHead>
                                        <TableHead className="hidden md:table-cell">Bergabung</TableHead>
                                        <TableHead className="w-24 pr-4 text-right">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {users.data.map((user) => (
                                        <TableRow key={user.id}>
                                            <TableCell className="pl-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-semibold text-foreground/80">
                                                        {getInitials(user.name)}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="truncate font-medium text-foreground">
                                                                {user.name}
                                                            </span>
                                                            {isSelf(user) && (
                                                                <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-medium">
                                                                    Anda
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <p className="truncate text-xs text-muted-foreground sm:hidden">
                                                            {user.email}
                                                        </p>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="hidden text-muted-foreground sm:table-cell">
                                                {user.email}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-wrap gap-1">
                                                    {user.roles.length > 0 ? (
                                                        user.roles.map((r) => (
                                                            <Badge
                                                                key={r.id}
                                                                variant="outline"
                                                                className="font-normal text-foreground/85"
                                                            >
                                                                {r.name}
                                                            </Badge>
                                                        ))
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">—</span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                                                {new Date(user.created_at).toLocaleDateString('id-ID', {
                                                    day: 'numeric',
                                                    month: 'short',
                                                    year: 'numeric',
                                                })}
                                            </TableCell>
                                            <TableCell className="pr-4 text-right">
                                                <div className="inline-flex items-center justify-end gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-8 text-muted-foreground hover:text-foreground"
                                                        onClick={() => openEditModal(user)}
                                                        aria-label={`Edit ${user.name}`}
                                                    >
                                                        <Pencil className="size-3.5" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-8 text-muted-foreground hover:text-destructive"
                                                        disabled={isSelf(user)}
                                                        onClick={() => !isSelf(user) && setDeleteTarget(user)}
                                                        aria-label={`Hapus ${user.name}`}
                                                    >
                                                        <Trash2 className="size-3.5" />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}

                        {/* Footer & Pagination */}
                        {users.total > 0 && (
                            <div className="flex flex-col items-center justify-between gap-3 border-t bg-muted/20 px-4 py-3 sm:flex-row">
                                <p className="text-xs text-muted-foreground tabular-nums">
                                    Menampilkan <span className="font-medium text-foreground">{users.from ?? 0}–{users.to ?? 0}</span> dari{' '}
                                    <span className="font-medium text-foreground">{users.total.toLocaleString('id-ID')}</span> pengguna
                                    {users.last_page > 1 && (
                                        <span className="text-muted-foreground">
                                            {' '}· Halaman {users.current_page} dari {users.last_page}
                                        </span>
                                    )}
                                </p>

                                {users.last_page > 1 && (
                                    <PaginationNav
                                        currentPage={users.current_page}
                                        lastPage={users.last_page}
                                        links={users.links}
                                        onPageChange={handlePageChange}
                                        variant="admin"
                                        tone="neutral"
                                        preserveState={true}
                                        preserveScroll={true}
                                    />
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Delete Dialog */}
            <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="size-5 text-destructive" />
                            Hapus User
                        </DialogTitle>
                        <DialogDescription>
                            Yakin ingin menghapus user <strong>{deleteTarget?.name}</strong>? Tindakan ini tidak dapat dibatalkan.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                            Batal
                        </Button>
                        <Button variant="destructive" onClick={handleDelete}>
                            <Trash2 className="mr-2 size-4" />
                            Hapus
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Create Dialog */}
            <Dialog
                open={createOpen}
                onOpenChange={(open) => {
                    if (!open) {
                        setCreateOpen(false);
                        reset();
                        clearErrors();
                    }
                }}
            >
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <User className="size-5 text-primary" />
                            Tambah User Baru
                        </DialogTitle>
                        <DialogDescription>
                            Masukkan informasi identitas pengguna baru dan pilih peran/hak aksesnya.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitCreate} className="space-y-4 py-2">
                        <UserFormFields
                            idPrefix="create"
                            data={data}
                            errors={errors}
                            roles={roles}
                            showPass={showPass}
                            showConfirm={showConfirm}
                            onToggleShowPass={() => setShowPass((v) => !v)}
                            onToggleShowConfirm={() => setShowConfirm((v) => !v)}
                            onChangeField={(field, value) => setData(field, value)}
                            onToggleRole={toggleRole}
                        />

                        <DialogFooter className="mt-4 border-t pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setCreateOpen(false);
                                    reset();
                                    clearErrors();
                                }}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={processing} className="gap-1.5">
                                <Save className="size-4" />
                                {processing ? 'Menyimpan...' : 'Simpan User'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Edit Dialog */}
            <Dialog open={!!editTarget} onOpenChange={(open) => !open && closeEditModal()}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <User className="size-5 text-primary" />
                            Edit User
                        </DialogTitle>
                        <DialogDescription>
                            Perbarui informasi dan hak akses pengguna. Kosongkan password jika tidak ingin menggantinya.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={submitEdit} className="space-y-4 py-2">
                        <UserFormFields
                            idPrefix="edit"
                            data={editForm.data}
                            errors={editForm.errors}
                            roles={roles}
                            isEdit
                            showPass={showEditPass}
                            showConfirm={showEditConfirm}
                            onToggleShowPass={() => setShowEditPass((v) => !v)}
                            onToggleShowConfirm={() => setShowEditConfirm((v) => !v)}
                            onChangeField={(field, value) => editForm.setData(field, value)}
                            onToggleRole={toggleEditRole}
                        />

                        <DialogFooter className="mt-4 border-t pt-2">
                            <Button type="button" variant="outline" onClick={closeEditModal}>
                                Batal
                            </Button>
                            <Button type="submit" disabled={editForm.processing} className="gap-1.5">
                                <Save className="size-4" />
                                {editForm.processing ? 'Menyimpan...' : 'Simpan Perubahan'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

UsersIndex.layout = {
    breadcrumbs: [{ title: 'Manajemen User', href: '/users' }],
};
