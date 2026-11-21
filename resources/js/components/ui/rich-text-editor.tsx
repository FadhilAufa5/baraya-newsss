import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import {
    Bold, Italic, Underline as UnderlineIcon, Strikethrough,
    List, ListOrdered, Quote, Code, Minus,
    AlignLeft, AlignCenter, AlignRight, AlignJustify,
    Heading1, Heading2, Heading3, Undo, Redo,
    Link as LinkIcon, Unlink, ImagePlus,
    Upload, X, Loader2, ExternalLink, Globe, FileImage,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState, useRef } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface RichTextEditorProps {
    value: string;
    onChange: (val: string) => void;
    placeholder?: string;
    className?: string;
    minHeight?: number;
}

interface ToolbarButtonProps {
    onClick: () => void;
    active?: boolean;
    disabled?: boolean;
    title: string;
    children: React.ReactNode;
}

function ToolbarButton({ onClick, active, disabled, title, children }: ToolbarButtonProps) {
    return (
        <button
            type="button"
            title={title}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'flex size-8 items-center justify-center rounded-md text-sm transition-colors cursor-pointer',
                active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                disabled && 'pointer-events-none opacity-40 cursor-not-allowed',
            )}
        >
            {children}
        </button>
    );
}

function ToolbarDivider() {
    return <div className="mx-1 h-5 w-px bg-border" />;
}

export default function RichTextEditor({
    value,
    onChange,
    placeholder = 'Tulis konten artikel di sini...',
    className,
    minHeight = 320,
}: RichTextEditorProps) {
    // ── Dialog States ──
    const [linkDialogOpen, setLinkDialogOpen] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');
    const [linkOpenInNewTab, setLinkOpenInNewTab] = useState(true);

    const [imageDialogOpen, setImageDialogOpen] = useState(false);
    const [imageTab, setImageTab] = useState<'upload' | 'url'>('upload');
    const [imageUrl, setImageUrl] = useState('');
    const [imageCaption, setImageCaption] = useState('');
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [filePreview, setFilePreview] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                heading: { levels: [1, 2, 3] },
            }),
            Underline,
            TextAlign.configure({ types: ['heading', 'paragraph'] }),
            Placeholder.configure({ placeholder }),
            CharacterCount,
            Link.configure({
                openOnClick: false,
                HTMLAttributes: {
                    class: 'text-red-600 underline hover:text-red-700 cursor-pointer',
                },
            }),
            Image.configure({
                inline: false,
                allowBase64: true,
                HTMLAttributes: {
                    class: 'rounded-xl shadow-md max-w-full mx-auto my-3',
                },
            }),
        ],
        content: value,
        onUpdate: ({ editor: ed }) => {
            onChange(ed.getHTML());
        },
        editorProps: {
            attributes: {
                class: 'prose prose-sm dark:prose-invert max-w-none focus:outline-none px-4 py-3',
                style: `min-height: ${minHeight}px`,
            },
        },
    });

    // Sync external value changes
    useEffect(() => {
        if (editor && value !== editor.getHTML()) {
            editor.commands.setContent(value, { emitUpdate: false });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    // ── Link Dialog Handlers ──
    const handleOpenLinkModal = () => {
        if (!editor) return;
        const currentHref = editor.getAttributes('link').href || '';
        const currentTarget = editor.getAttributes('link').target;
        setLinkUrl(currentHref);
        setLinkOpenInNewTab(currentTarget === '_blank' || !currentHref);
        setLinkDialogOpen(true);
    };

    const handleApplyLink = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!editor) return;

        let trimmed = linkUrl.trim();
        if (!trimmed) {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            setLinkDialogOpen(false);
            return;
        }

        // Auto-prepend https:// if missing protocol
        if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/') && !trimmed.startsWith('#') && !trimmed.startsWith('mailto:')) {
            trimmed = `https://${trimmed}`;
        }

        editor
            .chain()
            .focus()
            .extendMarkRange('link')
            .setLink({
                href: trimmed,
                target: linkOpenInNewTab ? '_blank' : null,
            })
            .run();

        setLinkDialogOpen(false);
        setLinkUrl('');
    };

    const handleRemoveLink = () => {
        if (!editor) return;
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
        setLinkDialogOpen(false);
        setLinkUrl('');
    };

    // ── Image Dialog Handlers ──
    const handleOpenImageModal = () => {
        setImageUrl('');
        setImageCaption('');
        setSelectedFile(null);
        setFilePreview(null);
        setUploadError(null);
        setImageTab('upload');
        setImageDialogOpen(true);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            setUploadError('Ukuran file maksimal 5MB');
            return;
        }

        setUploadError(null);
        setSelectedFile(file);

        const reader = new FileReader();
        reader.onload = () => {
            setFilePreview(reader.result as string);
        };
        reader.readAsDataURL(file);
    };

    const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            setUploadError('Hanya file gambar (JPG, PNG, WebP, GIF) yang diperbolehkan');
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            setUploadError('Ukuran file maksimal 5MB');
            return;
        }

        setUploadError(null);
        setSelectedFile(file);

        const reader = new FileReader();
        reader.onload = () => {
            setFilePreview(reader.result as string);
        };
        reader.readAsDataURL(file);
    };

    const handleInsertImage = async () => {
        if (!editor) return;

        if (imageTab === 'upload') {
            if (!selectedFile && !filePreview) {
                setUploadError('Silakan pilih file foto terlebih dahulu');
                return;
            }

            setIsUploading(true);
            setUploadError(null);

            try {
                if (selectedFile) {
                    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
                    const formData = new FormData();
                    formData.append('image', selectedFile);

                    const res = await fetch('/news/upload-image', {
                        method: 'POST',
                        body: formData,
                        headers: {
                            'X-Requested-With': 'XMLHttpRequest',
                            ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                        },
                    });

                    if (res.ok) {
                        const data = await res.json();
                        editor
                            .chain()
                            .focus()
                            .setImage({
                                src: data.url,
                                alt: imageCaption.trim() || selectedFile.name,
                            })
                            .run();
                        setImageDialogOpen(false);
                        return;
                    }
                }

                // Fallback to Base64 preview if server endpoint responded with error
                if (filePreview) {
                    editor
                        .chain()
                        .focus()
                        .setImage({
                            src: filePreview,
                            alt: imageCaption.trim() || 'Gambar Artikel',
                        })
                        .run();
                    setImageDialogOpen(false);
                }
            } catch {
                // If network fails, use base64 fallback so work is never lost
                if (filePreview) {
                    editor
                        .chain()
                        .focus()
                        .setImage({
                            src: filePreview,
                            alt: imageCaption.trim() || 'Gambar Artikel',
                        })
                        .run();
                    setImageDialogOpen(false);
                } else {
                    setUploadError('Gagal mengunggah foto. Silakan coba lagi.');
                }
            } finally {
                setIsUploading(false);
            }
        } else {
            // URL mode
            let trimmed = imageUrl.trim();
            if (!trimmed) {
                setUploadError('Silakan masukkan URL gambar');
                return;
            }

            if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
                trimmed = `https://${trimmed}`;
            }

            editor
                .chain()
                .focus()
                .setImage({
                    src: trimmed,
                    alt: imageCaption.trim() || 'Gambar Artikel',
                })
                .run();

            setImageDialogOpen(false);
        }
    };

    if (!editor) return null;

    const wordCount = editor.storage.characterCount?.words() ?? 0;
    const charCount = editor.storage.characterCount?.characters() ?? 0;

    return (
        <div className={cn('overflow-hidden rounded-xl border bg-background shadow-xs', className)}>
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-0.5 border-b bg-muted/30 px-2 py-1.5">
                {/* History */}
                <ToolbarButton title="Undo" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}>
                    <Undo className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Redo" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}>
                    <Redo className="size-3.5" />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Headings */}
                <ToolbarButton title="Heading 1" onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })}>
                    <Heading1 className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Heading 2" onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })}>
                    <Heading2 className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Heading 3" onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })}>
                    <Heading3 className="size-3.5" />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Formatting */}
                <ToolbarButton title="Tebal (Bold)" onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')}>
                    <Bold className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Miring (Italic)" onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')}>
                    <Italic className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Garis Bawah (Underline)" onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')}>
                    <UnderlineIcon className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Coret (Strikethrough)" onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')}>
                    <Strikethrough className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Kode Inline" onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')}>
                    <Code className="size-3.5" />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Link & Image (Modern Shadcn UI - No Browser Prompts) */}
                <ToolbarButton
                    title="Sisipkan Tautan (Link)"
                    onClick={handleOpenLinkModal}
                    active={editor.isActive('link')}
                >
                    <LinkIcon className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton
                    title="Hapus Tautan"
                    onClick={() => editor.chain().focus().unsetLink().run()}
                    disabled={!editor.isActive('link')}
                >
                    <Unlink className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton
                    title="Sisipkan Foto / Gambar"
                    onClick={handleOpenImageModal}
                >
                    <ImagePlus className="size-3.5" />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Alignment */}
                <ToolbarButton title="Rata Kiri" onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })}>
                    <AlignLeft className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Rata Tengah" onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })}>
                    <AlignCenter className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Rata Kanan" onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })}>
                    <AlignRight className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Rata Kanan-Kiri (Justify)" onClick={() => editor.chain().focus().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })}>
                    <AlignJustify className="size-3.5" />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Lists */}
                <ToolbarButton title="Daftar Poin (Bullet List)" onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')}>
                    <List className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Daftar Nomor (Numbered List)" onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')}>
                    <ListOrdered className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Kutipan (Blockquote)" onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')}>
                    <Quote className="size-3.5" />
                </ToolbarButton>
                <ToolbarButton title="Garis Pembatas (Divider)" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
                    <Minus className="size-3.5" />
                </ToolbarButton>
            </div>

            {/* Editor Area */}
            <EditorContent editor={editor} />

            {/* Word / Char Count Footer */}
            <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground">
                <span className="text-muted-foreground/60">
                    Enter = paragraf baru · Shift+Enter = baris baru
                </span>
                <div className="flex items-center gap-3 font-medium">
                    <span>{wordCount} kata</span>
                    <span>·</span>
                    <span>{charCount} karakter</span>
                </div>
            </div>

            {/* ═══════════════════════════════════════════════════════════════
                MODAL 1: Tautan / Link (Shadcn Dialog)
            ═══════════════════════════════════════════════════════════════ */}
            <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base font-semibold">
                            <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <LinkIcon className="size-4" />
                            </div>
                            {editor.isActive('link') ? 'Edit Tautan' : 'Sisipkan Tautan'}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Masukkan URL tujuan tautan untuk teks yang dipilih di artikel.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleApplyLink} className="space-y-4 pt-1">
                        <div className="space-y-1.5">
                            <Label htmlFor="link-url" className="text-xs font-medium">
                                Alamat URL Tautan
                            </Label>
                            <div className="relative">
                                <Globe className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                                <Input
                                    id="link-url"
                                    type="text"
                                    placeholder="https://contoh.com/artikel-terkait"
                                    value={linkUrl}
                                    onChange={(e) => setLinkUrl(e.target.value)}
                                    className="pl-9 text-sm"
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div className="flex items-center space-x-2">
                            <Checkbox
                                id="link-target"
                                checked={linkOpenInNewTab}
                                onCheckedChange={(checked) => setLinkOpenInNewTab(Boolean(checked))}
                            />
                            <Label htmlFor="link-target" className="text-xs font-normal cursor-pointer flex items-center gap-1">
                                Buka di tab baru
                                <ExternalLink className="size-3 text-muted-foreground inline" />
                            </Label>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0 pt-2">
                            {editor.isActive('link') && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={handleRemoveLink}
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive mr-auto cursor-pointer"
                                >
                                    <Unlink className="size-3.5 mr-1" />
                                    Hapus Tautan
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setLinkDialogOpen(false)}
                                className="cursor-pointer"
                            >
                                Batal
                            </Button>
                            <Button type="submit" size="sm" className="cursor-pointer">
                                Terapkan Tautan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* ═══════════════════════════════════════════════════════════════
                MODAL 2: Foto / Gambar (Shadcn Dialog with File Upload & URL)
            ═══════════════════════════════════════════════════════════════ */}
            <Dialog open={imageDialogOpen} onOpenChange={setImageDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base font-semibold">
                            <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <ImagePlus className="size-4" />
                            </div>
                            Sisipkan Gambar ke Artikel
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Unggah foto langsung dari perangkat Anda atau masukkan alamat URL gambar.
                        </DialogDescription>
                    </DialogHeader>

                    <Tabs
                        value={imageTab}
                        onValueChange={(v) => {
                            setImageTab(v as 'upload' | 'url');
                            setUploadError(null);
                        }}
                        className="w-full pt-1"
                    >
                        <TabsList className="grid w-full grid-cols-2 h-9">
                            <TabsTrigger value="upload" className="text-xs gap-1.5">
                                <Upload className="size-3.5" />
                                Pilih File Foto
                            </TabsTrigger>
                            <TabsTrigger value="url" className="text-xs gap-1.5">
                                <Globe className="size-3.5" />
                                Tautan URL
                            </TabsTrigger>
                        </TabsList>

                        {/* TAB 1: Upload File */}
                        <TabsContent value="upload" className="space-y-3 pt-3">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                                className="hidden"
                                onChange={handleFileChange}
                            />

                            {filePreview ? (
                                <div className="space-y-2">
                                    <div className="relative group overflow-hidden rounded-xl border bg-muted/30 p-2 flex items-center justify-center">
                                        <img
                                            src={filePreview}
                                            alt="Preview"
                                            className="max-h-56 w-auto max-w-full rounded-lg object-contain shadow-xs"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedFile(null);
                                                setFilePreview(null);
                                                if (fileInputRef.current) fileInputRef.current.value = '';
                                            }}
                                            className="absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-black/70 text-white shadow hover:bg-black transition-colors cursor-pointer"
                                            title="Hapus foto"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </div>

                                    {selectedFile && (
                                        <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                                            <span className="truncate max-w-[240px] font-medium flex items-center gap-1.5">
                                                <FileImage className="size-3.5 shrink-0 text-primary" />
                                                {selectedFile.name}
                                            </span>
                                            <span>{(selectedFile.size / 1024).toFixed(0)} KB</span>
                                        </div>
                                    )}

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => fileInputRef.current?.click()}
                                        className="w-full text-xs h-8 cursor-pointer"
                                    >
                                        Ganti Foto Lain
                                    </Button>
                                </div>
                            ) : (
                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={handleDropFile}
                                    className="flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/15 p-7 text-center transition-all hover:border-primary/50 hover:bg-muted/30 cursor-pointer"
                                >
                                    <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                                        <Upload className="size-5" />
                                    </div>
                                    <div className="space-y-0.5">
                                        <p className="text-xs font-semibold text-foreground">
                                            Klik untuk memilih foto dari komputer
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            atau seret dan lepas (drag & drop) file foto ke sini
                                        </p>
                                    </div>
                                    <p className="text-[10px] text-muted-foreground/80 font-medium">
                                        JPG, PNG, WebP, GIF · Maksimal 5MB
                                    </p>
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label htmlFor="image-caption-file" className="text-xs font-medium">
                                    Keterangan / Alt Text (Opsional)
                                </Label>
                                <Input
                                    id="image-caption-file"
                                    type="text"
                                    placeholder="Contoh: Suasana penyerahan bantuan di lokasi"
                                    value={imageCaption}
                                    onChange={(e) => setImageCaption(e.target.value)}
                                    className="text-xs h-8"
                                />
                            </div>
                        </TabsContent>

                        {/* TAB 2: Masukkan URL */}
                        <TabsContent value="url" className="space-y-3 pt-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="image-url" className="text-xs font-medium">
                                    Alamat URL Gambar
                                </Label>
                                <div className="relative">
                                    <Globe className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                                    <Input
                                        id="image-url"
                                        type="text"
                                        placeholder="https://images.unsplash.com/photo-..."
                                        value={imageUrl}
                                        onChange={(e) => setImageUrl(e.target.value)}
                                        className="pl-9 text-xs"
                                        autoFocus
                                    />
                                </div>
                            </div>

                            {imageUrl.trim() && (
                                <div className="overflow-hidden rounded-xl border bg-muted/30 p-2 flex items-center justify-center">
                                    <img
                                        src={imageUrl}
                                        alt="Preview"
                                        onError={() => setUploadError('URL gambar tidak valid atau tidak dapat dimuat')}
                                        onLoad={() => setUploadError(null)}
                                        className="max-h-44 w-auto max-w-full rounded-lg object-contain shadow-xs"
                                    />
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label htmlFor="image-caption-url" className="text-xs font-medium">
                                    Keterangan / Alt Text (Opsional)
                                </Label>
                                <Input
                                    id="image-caption-url"
                                    type="text"
                                    placeholder="Contoh: Ilustrasi kegiatan"
                                    value={imageCaption}
                                    onChange={(e) => setImageCaption(e.target.value)}
                                    className="text-xs h-8"
                                />
                            </div>
                        </TabsContent>
                    </Tabs>

                    {uploadError && (
                        <p className="text-xs text-destructive font-medium px-1">
                            {uploadError}
                        </p>
                    )}

                    <DialogFooter className="pt-2 gap-2 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isUploading}
                            onClick={() => setImageDialogOpen(false)}
                            className="cursor-pointer"
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={isUploading || (imageTab === 'upload' && !filePreview) || (imageTab === 'url' && !imageUrl.trim())}
                            onClick={handleInsertImage}
                            className="cursor-pointer gap-1.5"
                        >
                            {isUploading && <Loader2 className="size-3.5 animate-spin" />}
                            {isUploading ? 'Mengunggah Foto...' : 'Sisipkan Foto'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
