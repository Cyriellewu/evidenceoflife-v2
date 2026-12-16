import { Composer } from '@/components/composer/Composer';
import { KeyboardEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { DoodleNotepad } from '@/components/DoodleIcons';
import { FolderInput, GripVertical, Link2, Plus, X } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu';
import { DoodleCheckbox, DoodleStrikeText } from '@/components/DoodleCircle';
import { SwipeToDeleteRow } from '@/components/views/notes/SwipeToDeleteRow';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useNoteCategories } from '@/hooks/useNoteCategories';
import { MAX_CATEGORY_NAME, UNSORTED_ID, effectiveCategory, fallbackCategoryId, type NoteCategory } from '@/lib/noteCategories';
import { libraryAnnouncements, pickUpFeedback, useLibrarySensors } from '@/lib/libraryDnd';
import { useStickyNotes, StickyCategory, StickyNote } from '@/hooks/useStickyNotes';
import { useLanguage } from '@/hooks/useLanguage';
import { cn, isEnterSubmit, isImeEnter } from '@/lib/utils';
import { normalizeUrl, extractFirstUrl, getDomain as getSiteFallback } from '@/lib/linkUtils';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { StorageImage } from '@/components/StorageImage';
import { MomentLinkPreview } from '@/types';
import { validatePhotoFile } from '@/lib/photoValidation';
import { useProfile } from '@/hooks/useProfile';
import { showUndoToast } from '@/lib/undoToast';
import { WashiTape } from '@/components/views/today/RecapScrapbook';
import { tapeCornerFor, tapeTiltFor } from '@/components/views/today/recapLayout';
import { noteTiltFor } from '@/lib/noteTilt';
import { SheetHeader } from '@/components/sheet/SheetShell';

// Note tones: each entry is a `.note-<hue>` class (index.css) that derives
// surface / ink / hairline from one existing habit hue token, so light and
// dark parity is automatic and nothing is hard-coded. Cards are solid tints
// (no glass-tint): a translucent card over a pure-black canvas only muddied
// the hue, and solid fills keep text contrast predictable.
const tone = (hue: string) => ({
  tone: `note-tone note-${hue}`,
  bg: `note-tone note-${hue} bg-[color:var(--note-surface)]`,
  card: `note-tone note-${hue} bg-[color:var(--note-surface)]`,
  border: 'border-[color:var(--note-line)]',
  header: 'bg-[color:var(--note-wash)]',
  dot: 'bg-[color:var(--note-dot)]',
  text: 'text-[color:var(--note-ink)]',
});

const COLOR_PALETTES = ['peach', 'sage', 'cream', 'rose', 'lavender', 'dusty'].map(tone);

type Tab = NoteCategory;

type StyleConfig = {
  tone: string; dot: string;
  bg: string; card: string; border: string; header: string; text: string;
  label: string; sublabel: string; notePlaceholder: string; addItem: string; confirmDelete: string;
};

const STICKY_TYPE = {
  noteTitle: 'font-serif text-subhead font-semibold',
  itemBody: 'font-serif text-subhead leading-snug',
  meta: 'text-xs',
  tabLabel: 'text-xs font-medium',
  tabCount: 'text-xs font-semibold',
  composer: 'text-sm font-medium',
} as const;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function getPastedImages(clipboardItems: DataTransferItemList): Promise<string[]> {
  const imageFiles = Array.from(clipboardItems)
    .filter(item => item.type.startsWith('image/'))
    .map(item => item.getAsFile())
    .filter((file): file is File => Boolean(file))
    .filter(file => validatePhotoFile(file));

  if (imageFiles.length === 0) return [];
  return Promise.all(imageFiles.map(fileToDataUrl));
}

/**
 * One checklist row: drag left to delete; long-press, right-click or the menu
 * key opens a menu with the same action in words, plus links & images.
 */
function ItemMenu({ children, onDelete, onToggleLinks, linksOpen }: {
  children: ReactNode;
  onDelete: () => void;
  onToggleLinks?: () => void;
  linksOpen?: boolean;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger className="block">
        <SwipeToDeleteRow onDelete={onDelete}>{children}</SwipeToDeleteRow>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {onToggleLinks && (
          <ContextMenuItem onSelect={onToggleLinks}>{linksOpen ? 'Hide links & images' : 'Add link or image'}</ContextMenuItem>
        )}
        <ContextMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">Delete item</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function NoteCard({
  note,
  config,
  onAddItem,
  onRenameItem,
  onAttachItemLink,
  onRemoveItemLink,
  onAttachItemImage,
  onRemoveItemImage,
  onToggleItem,
  onDeleteItem,
  onDelete,
  onRename,
  dragHandle,
  moveMenu,
}: {
  note: StickyNote;
  config: StyleConfig;
  onAddItem: (text: string, options?: { images?: string[]; links?: MomentLinkPreview[] }) => void;
  onRenameItem: (itemId: string, text: string) => void;
  onAttachItemLink: (itemId: string, link: MomentLinkPreview) => void;
  onRemoveItemLink: (itemId: string, linkUrl: string) => void;
  onAttachItemImage: (itemId: string, image: string) => void;
  onRemoveItemImage: (itemId: string, image: string) => void;
  onToggleItem: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onDelete: () => void;
  onRename: (title: string) => void;
  dragHandle?: ReactNode;
  moveMenu?: ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemDraft, setItemDraft] = useState('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [linkDrafts, setLinkDrafts] = useState<Record<string, string>>({});
  const [addingLinkForId, setAddingLinkForId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/35 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent';
  const focusField = 'focus-visible:outline-none focus-visible:border-current/60';

  const buildLinkPreview = async (rawValue: string): Promise<MomentLinkPreview | null> => {
    const url = normalizeUrl(rawValue);
    if (!url) return null;
    const siteFallback = getSiteFallback(url);
    try {
      const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
      if (!error && data) {
        return {
          url,
          title: typeof data.title === 'string' ? data.title : siteFallback,
          description: typeof data.description === 'string' ? data.description : undefined,
          image: typeof data.image === 'string' ? data.image : undefined,
          siteName: typeof data.siteName === 'string' ? data.siteName : siteFallback,
        };
      }
    } catch (err) {
      console.error('Sticky note link preview failed:', err);
    }
    return { url, title: siteFallback, siteName: siteFallback };
  };

  const addLinkAsItem = async (rawValue: string, fallbackText?: string) => {
    const preview = await buildLinkPreview(rawValue);
    if (!preview) return false;
    const label = fallbackText?.trim() || preview.title || preview.siteName || getSiteFallback(preview.url);
    onAddItem(label, { links: [preview] });
    setDraft('');
    inputRef.current?.focus();
    return true;
  };

  const submitItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    const pastedUrl = extractFirstUrl(trimmed);
    if (pastedUrl && pastedUrl === trimmed) {
      void addLinkAsItem(pastedUrl);
      return;
    }
    onAddItem(trimmed);
    setDraft('');
    inputRef.current?.focus();
  };

  const handleAddItemPaste = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedUrl = extractFirstUrl(e.clipboardData.getData('text'));
    if (pastedUrl) {
      e.preventDefault();
      const currentText = draft.trim();
      void addLinkAsItem(pastedUrl, currentText);
      return;
    }

    const images = await getPastedImages(e.clipboardData.items);
    if (images.length === 0) return;
    e.preventDefault();
    try {
      onAddItem(draft.trim() || 'Image', { images });
      setDraft('');
      toast.success(images.length > 1 ? `${images.length} images pasted` : 'Image pasted');
    } catch (err) {
      console.error('Failed to paste image into sticky note item:', err);
      toast.error('Could not paste image');
    }
  };

  const handleExpandedInputPaste = async (e: React.ClipboardEvent<HTMLInputElement>, itemId: string) => {
    const pastedUrl = extractFirstUrl(e.clipboardData.getData('text'));
    if (pastedUrl) {
      e.preventDefault();
      setLinkDrafts(prev => ({ ...prev, [itemId]: pastedUrl }));
      await submitItemLink(itemId, pastedUrl);
      return;
    }

    const images = await getPastedImages(e.clipboardData.items);
    if (images.length === 0) return;
    e.preventDefault();
    images.forEach(image => onAttachItemImage(itemId, image));
    setExpandedItemId(itemId);
    toast.success(images.length > 1 ? `${images.length} images pasted` : 'Image pasted');
  };

  const submitTitle = () => {
    if (titleDraft.trim()) onRename(titleDraft.trim());
    else setTitleDraft(note.title);
    setEditingTitle(false);
  };

  const submitItemEdit = (itemId: string, originalText: string) => {
    const trimmed = itemDraft.trim();
    if (trimmed && trimmed !== originalText) {
      onRenameItem(itemId, trimmed);
    } else {
      setItemDraft(originalText);
    }
    setEditingItemId(null);
  };

  const submitItemLink = async (itemId: string, rawValue?: string) => {
    const raw = rawValue ?? linkDrafts[itemId] ?? '';
    const url = normalizeUrl(raw);
    if (!url) {
      toast.error('Invalid link');
      return;
    }

    const targetItem = note.items.find(it => it.id === itemId);
    if (targetItem?.links?.some(link => link.url === url)) {
      setLinkDrafts(prev => ({ ...prev, [itemId]: '' }));
      toast.info('This link is already added');
      return;
    }

    setAddingLinkForId(itemId);
    try {
      const preview = await buildLinkPreview(url);
      if (!preview) throw new Error('Invalid link');

      onAttachItemLink(itemId, preview);
      setExpandedItemId(itemId);
      setLinkDrafts(prev => ({ ...prev, [itemId]: '' }));
    } catch (err) {
      console.error('Sticky note link preview failed:', err);
      toast.warning('Preview unavailable, but the link can still be saved');
      onAttachItemLink(itemId, {
        url,
        title: getSiteFallback(url),
        siteName: getSiteFallback(url),
      });
      setExpandedItemId(itemId);
      setLinkDrafts(prev => ({ ...prev, [itemId]: '' }));
    } finally {
      setAddingLinkForId(null);
    }
  };

  const activeItems = note.items.filter(it => !it.done);
  const doneItems = note.items.filter(it => it.done);

  return (
    <div
      data-testid="note-card"
      style={{ transform: `rotate(${noteTiltFor(note.id)}deg)` }}
      className={cn(
        'note-paper group/card relative flex flex-col gap-2 rounded-lg p-3 pt-4 focus-within:ring-2 focus-within:ring-current/15',
        config.card, config.border, 'border',
      )}
    >
      {/* A strip of washi tape holds the note to the board. */}
      <WashiTape corner={tapeCornerFor(note.id)} tilt={tapeTiltFor(note.id)} />
      {/* Title */}
      <div className="flex items-start gap-1">
        {dragHandle}
        {editingTitle ? (
          <input
            autoFocus
            value={titleDraft}
            onChange={e => setTitleDraft(e.target.value)}
            onBlur={submitTitle}
            onKeyDown={e => {
              if (isEnterSubmit(e)) submitTitle();
              if (e.key === 'Escape') { setTitleDraft(note.title); setEditingTitle(false); }
            }}
            className={cn('flex-1 bg-transparent border-b border-current/30', STICKY_TYPE.noteTitle, focusField, config.text)}
          />
        ) : (
          <button
            onClick={() => { setEditingTitle(true); setTitleDraft(note.title); }}
            className={cn('flex-1 rounded-sm px-0.5 text-left leading-snug', STICKY_TYPE.noteTitle, focusRing, config.text)}
          >
            {note.title}
          </button>
        )}
        {moveMenu}
        <button
          onClick={() => onDelete()}
          aria-label="Delete note"
          className={cn(
            'flex-shrink-0 -mr-1 -mt-1 p-2 rounded-full transition-colors',
            focusRing,
            'text-current/40 hover:text-current hover:bg-current/10',
            config.text,
          )}
        >
          <X size={14} />
        </button>
      </div>

      {/* Divider */}
      <div className="h-px bg-current/20" />

      {/* Active items */}
      <div className="flex flex-col gap-1">
        {activeItems.map(item => {
          const hasLinks = (item.links?.length || 0) > 0;
          const hasImages = (item.images?.length || 0) > 0;
          const hasAttachments = hasLinks || hasImages;
          const primaryLink = item.links?.[0];
          const isGenericLinkTitle = /^(link|links|url|链接)$/i.test(item.text.trim());
          const itemDisplayText = hasLinks && isGenericLinkTitle
            ? (primaryLink?.title || primaryLink?.siteName || item.text)
            : item.text;
          return (
            <div key={item.id} className="group/item">
              <ItemMenu
                onDelete={() => onDeleteItem(item.id)}
                onToggleLinks={() => setExpandedItemId(prev => prev === item.id ? null : item.id)}
                linksOpen={expandedItemId === item.id}
              >
              <div className="flex items-start gap-2 py-0.5">
                <button
                  onClick={() => onToggleItem(item.id)}
                  aria-label="Toggle item"
                  className={cn('mt-[1px] flex-shrink-0 rounded-sm p-1 -m-1 text-current/60', focusRing, config.text)}
                >
                  <DoodleCheckbox checked={false} size={18} />
                </button>
                {editingItemId === item.id ? (
                  <input
                    autoFocus
                    value={itemDraft}
                    onChange={e => setItemDraft(e.target.value)}
                    onBlur={() => submitItemEdit(item.id, item.text)}
                    onKeyDown={e => {
                      if (isEnterSubmit(e)) submitItemEdit(item.id, item.text);
                      if (e.key === 'Escape') { setItemDraft(item.text); setEditingItemId(null); }
                    }}
                    className={cn('flex-1 bg-transparent border-b border-current/20', STICKY_TYPE.itemBody, focusField, config.text)}
                  />
                ) : (
                  <button
                    onClick={() => { setEditingItemId(item.id); setItemDraft(item.text); }}
                    onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); onDeleteItem(item.id); } }}
                    className={cn('flex-1 rounded-sm px-0.5 text-left', STICKY_TYPE.itemBody, focusRing, config.text)}
                  >
                    {itemDisplayText}
                  </button>
                )}
                {hasAttachments && (
                  <button
                    onClick={() => setExpandedItemId(prev => prev === item.id ? null : item.id)}
                    aria-label="Links & images"
                    aria-expanded={expandedItemId === item.id}
                    className={cn('flex-shrink-0 p-2 -m-2 rounded text-current/70 hover:text-current', focusRing, config.text)}
                  >
                    <Link2 size={14} />
                  </button>
                )}
              </div>
              </ItemMenu>
              {expandedItemId === item.id && (
                <div className="ml-[26px] mt-1.5 space-y-1.5">
                  {hasAttachments && (
                    <div className="grid min-w-0 gap-1.5">
                      {(item.links || []).map(link => {
                        let domain = '';
                        try { domain = new URL(link.url).hostname.replace(/^www\./, ''); } catch { domain = ''; }
                        return (
                          <div key={link.url} className={cn('group/link flex min-w-0 max-w-full items-center gap-2 rounded-[11px] bg-current/[0.06] px-2 py-1.5 transition-colors hover:bg-current/[0.1]', config.text)}>
                            <img
                              src={`https://www.google.com/s2/favicons?domain=${domain}&sz=24`}
                              alt=""
                              loading="lazy"
                              onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                              className="h-4 w-4 flex-shrink-0 rounded-[5px] bg-white/55 object-cover"
                            />
                            <a href={link.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 text-current/90 hover:text-current">
                              <span className={cn('block truncate font-medium leading-tight', STICKY_TYPE.meta)}>
                                {link.title || domain}
                              </span>
                              <span className={cn('mt-0.5 block truncate leading-tight text-current/55', STICKY_TYPE.meta)}>
                                {domain}
                              </span>
                            </a>
                            <button
                              onClick={() => onRemoveItemLink(item.id, link.url)}
                              aria-label="Remove link"
                              className={cn('flex-shrink-0 p-1.5 -m-1.5 rounded text-current/45 transition-colors hover:text-current', focusRing)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}
                      {(item.images || []).map((image, index) => (
                        <div key={`${item.id}-image-${index}`} className="group relative w-full overflow-hidden rounded-xl border border-black/10 dark:border-white/10">
                          <button
                            onClick={() => onRemoveItemImage(item.id, image)}
                            aria-label="Remove image"
                            className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/65"
                          >
                            <X size={12} />
                          </button>
                          <StorageImage src={image} alt="" className="h-[100px] w-full object-cover" />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex min-w-0 items-center gap-1.5 rounded-[10px] bg-current/[0.04] px-2 py-1.5">
                    <Link2 size={12} className={cn('flex-shrink-0 text-current/55', config.text)} />
                    <input
                      value={linkDrafts[item.id] || ''}
                      onChange={e => setLinkDrafts(prev => ({ ...prev, [item.id]: e.target.value }))}
                      onPaste={e => { void handleExpandedInputPaste(e, item.id); }}
                      onKeyDown={e => {
                        if (isEnterSubmit(e)) { e.preventDefault(); void submitItemLink(item.id); }
                      }}
                      placeholder={(item.links?.length || 0) > 0 ? 'Paste another link...' : 'Paste a link...'}
                      className={cn('min-w-0 flex-1 bg-transparent placeholder:text-current/40', STICKY_TYPE.meta, focusField, config.text)}
                    />
                    <button
                      onClick={() => void submitItemLink(item.id)}
                      disabled={addingLinkForId === item.id || !(linkDrafts[item.id] || '').trim()}
                      aria-label="Add link"
                      className={cn('p-1.5 -m-1.5 rounded text-current/55 disabled:text-current/25 hover:text-current/90 transition-colors', focusRing, config.text)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Done items */}
        {doneItems.map(item => (
          <div key={item.id} className="group/item">
            <ItemMenu onDelete={() => onDeleteItem(item.id)}>
              <div className="flex items-start gap-2 py-0.5">
                <button
                  onClick={() => onToggleItem(item.id)}
                  aria-label="Toggle item"
                  className={cn('mt-[1px] flex-shrink-0 rounded-sm p-1 -m-1 text-current/60', focusRing, config.text)}
                >
                  <DoodleCheckbox checked size={18} />
                </button>
                <button
                  onClick={() => { setEditingItemId(item.id); setItemDraft(item.text); }}
                  onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); onDeleteItem(item.id); } }}
                  className={cn('flex-1 rounded-sm px-0.5 text-left text-current/55 hover:text-current/70', STICKY_TYPE.itemBody, focusRing, config.text)}
                >
                  <DoodleStrikeText done>{item.text}</DoodleStrikeText>
                </button>
              </div>
            </ItemMenu>
          </div>
        ))}
      </div>

      {/* Add item input */}
      <div className="flex items-center gap-1.5 mt-1">
        <input
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (isEnterSubmit(e)) submitItem(); }}
          onPaste={(e) => { void handleAddItemPaste(e); }}
          placeholder={config.addItem}
          className={cn('flex-1 bg-transparent font-serif placeholder:text-current/45', STICKY_TYPE.meta, focusField, config.text)}
        />
        <button
          onClick={submitItem}
          disabled={!draft.trim()}
          aria-label="Add item"
          className={cn('h-8 w-8 rounded-full flex items-center justify-center transition-all disabled:opacity-25', focusRing, config.header, config.text)}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}


const CAT_PREFIX = 'cat:';
/** Drag id of a category chip itself (the chip is also the `cat:` drop target for notes). */
const TAB_DRAG_PREFIX = 'tabdrag:';
const SHELL_FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--surface-soft))]';
const GRIP_BUTTON = 'flex h-8 w-8 flex-shrink-0 touch-none items-center justify-center rounded-full -ml-1.5 -mt-1 cursor-grab active:cursor-grabbing text-current/40 hover:text-current hover:bg-current/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/35';

// Chips win only while the pointer is over one (drop = move to that category);
// otherwise the nearest note decides where the dragged note lands.
const collisionDetection: CollisionDetection = args => {
  // Dragging a category chip: only other chips are targets, nearest wins.
  if (String(args.active.id).startsWith(TAB_DRAG_PREFIX)) {
    const self = `${CAT_PREFIX}${String(args.active.id).slice(TAB_DRAG_PREFIX.length)}`;
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(c => String(c.id).startsWith(CAT_PREFIX) && c.id !== self),
    });
  }
  const chips = pointerWithin(args).filter(c => String(c.id).startsWith(CAT_PREFIX));
  if (chips.length > 0) return chips;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(c => !String(c.id).startsWith(CAT_PREFIX)),
  });
};

function SortableNote({ id, children }: {
  id: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { t } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t('library.dragHandle')}
      title={t('library.dragHandle')}
      className={GRIP_BUTTON}
    >
      <GripVertical size={14} />
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('mb-5 break-inside-avoid', isDragging && 'relative z-10 opacity-80 shadow-lg motion-reduce:transition-none')}
    >
      {children(handle)}
    </div>
  );
}

function CategoryChip({
  tab, pal, count, isActive, isEditing, draft, canEdit,
  onSelect, onStartEdit, onDraftChange, onCommit, onCancel, onDelete, onCycleColor,
}: {
  tab: Tab; pal: StyleConfigPalette; count: number; isActive: boolean; isEditing: boolean; draft: string;
  canEdit: boolean;
  onSelect: () => void; onStartEdit: () => void; onDraftChange: (v: string) => void;
  onCommit: () => void; onCancel: () => void; onDelete: () => void; onCycleColor: () => void;
}) {
  const { t } = useLanguage();
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `${CAT_PREFIX}${tab.id}` });
  // Reorder with dnd-kit (long-press on touch, small move with a mouse). The old
  // HTML5 draggable never fires on iOS, so chips could not be reordered on a phone.
  const { setNodeRef: setDragRef, attributes, listeners, transform, isDragging } = useDraggable({
    id: `${TAB_DRAG_PREFIX}${tab.id}`,
    disabled: !canEdit || isEditing,
  });
  const setNodeRef = (el: HTMLDivElement | null) => { setDropRef(el); setDragRef(el); };
  // dnd-kit sets aria-disabled while dragging is off (e.g. renaming). On the chip
  // that would mark the rename input inside it as disabled, so leave it out.
  const { 'aria-disabled': _ariaDisabled, ...dragAttributes } = attributes;
  const iconButton = cn('p-1.5 -m-1.5 rounded transition-[opacity,color] flex-shrink-0 text-current/45 hover:text-current/80', SHELL_FOCUS_RING, isActive ? pal.text : 'text-muted-foreground');
  return (
    <div
      ref={setNodeRef}
      data-testid="category-chip"
      {...(canEdit ? dragAttributes : {})}
      {...(canEdit ? listeners : {})}
      // dnd-kit marks the node role="button"; the chip holds real buttons (name,
      // colour, delete), so expose it as a group to avoid a button inside a button.
      role="group"
      style={transform ? { transform: CSS.Translate.toString(transform), zIndex: 20, position: 'relative' } : undefined}
      className={cn(
        'group/tab flex min-h-9 max-w-full shrink-0 select-none items-center gap-1 whitespace-nowrap rounded-full border transition-all px-1.5 py-1 [-webkit-touch-callout:none]',
        // touch-none: otherwise the browser claims the finger as a pan and cancels the
        // long-press drag. The chip row sits in the fixed header, so nothing scrolls under it.
        canEdit && 'cursor-grab touch-none active:cursor-grabbing',
        isActive
          ? cn(pal.bg, pal.border, pal.text, 'shadow-sm ring-1 ring-current/15')
          : 'text-muted-foreground border-border/70 bg-background/70 hover:text-foreground hover:border-border',
        isOver && 'ring-2 ring-primary/50',
        isDragging && 'shadow-lg ring-2 ring-primary/40',
      )}
    >
      {canEdit ? (
        <button
          onClick={onCycleColor}
          className={cn('flex h-6 w-5 flex-shrink-0 items-center justify-center rounded-full hover:bg-current/10 transition-colors', SHELL_FOCUS_RING, pal.text)}
          title={t('library.category.color')}
          aria-label={t('library.category.color')}
        >
          <span className={cn('h-2.5 w-2.5 rounded-full', pal.tone, pal.dot)} />
        </button>
      ) : (
        <span className="flex h-6 w-5 flex-shrink-0 items-center justify-center" aria-hidden="true">
          <span className={cn('h-2.5 w-2.5 rounded-full', pal.tone, pal.dot)} />
        </span>
      )}
      {isEditing ? (
        <input
          autoFocus
          value={draft}
          maxLength={MAX_CATEGORY_NAME}
          aria-label={t('library.category.rename')}
          onChange={e => onDraftChange(e.target.value)}
          onBlur={onCommit}
          onKeyDown={e => {
            if (e.key === 'Enter' && !isImeEnter(e.nativeEvent)) onCommit();
            if (e.key === 'Escape') onCancel();
          }}
          className={cn('w-20 border-b border-current/30 bg-transparent focus-visible:outline-none focus-visible:border-current/60', STICKY_TYPE.tabLabel, pal.text)}
          onClick={e => e.stopPropagation()}
        />
      ) : (
        <button
          onClick={isActive && canEdit ? onStartEdit : onSelect}
          onDoubleClick={canEdit ? onStartEdit : undefined}
          aria-pressed={isActive}
          className={cn('min-w-0 max-w-[11rem] truncate whitespace-nowrap rounded-sm px-0.5', STICKY_TYPE.tabLabel, SHELL_FOCUS_RING, isActive ? pal.text : '')}
          title={tab.name}
        >
          {tab.name}
        </button>
      )}
      {count > 0 && (
        <span
          className={cn(
            'min-w-[18px] rounded-full px-1.5 py-0.5 text-center tabular-nums',
            STICKY_TYPE.tabCount,
            isActive ? 'bg-current/12 text-current' : 'bg-muted text-muted-foreground',
          )}
        >
          {count}
        </span>
      )}
      {/* Delete lives on the selected chip only (tap its name again to rename), so a row of chips stays one line wide. */}
      {canEdit && isActive && !isEditing && (
        <button
          onClick={e => { e.stopPropagation(); onDelete(); }}
          className={iconButton}
          title={t('library.category.delete')}
          aria-label={t('library.category.delete')}
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

type StyleConfigPalette = (typeof COLOR_PALETTES)[number];

export function StickyNotesView({ titleSlot }: { titleSlot?: ReactNode } = {}) {
  const { notes, addNote, deleteNote, restoreNote, renameNote, moveNote, reassignCategory, addItem, renameItem, attachItemLink, removeItemLink, attachItemImage, removeItemImage, toggleItem, deleteItem, restoreItem } = useStickyNotes();
  const { t, lang } = useLanguage();
  const cats = useNoteCategories();
  const sensors = useLibrarySensors();

  const handleDeleteNote = (id: string) => {
    const index = notes.findIndex(n => n.id === id);
    const snapshot = notes[index];
    deleteNote(id);
    if (!snapshot) return;
    const label = snapshot.title?.trim() || (lang === 'zh' ? '这张便签' : 'this note');
    showUndoToast({
      description: lang === 'zh' ? `已删除“${label}”` : `Deleted “${label}”`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { restoreNote(snapshot, index); },
    });
  };

  const handleDeleteItem = (noteId: string, itemId: string) => {
    const items = notes.find(n => n.id === noteId)?.items ?? [];
    const index = items.findIndex(it => it.id === itemId);
    const snapshot = items[index];
    deleteItem(noteId, itemId);
    if (!snapshot) return;
    showUndoToast({
      description: lang === 'zh' ? '已删除' : 'Item deleted',
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { restoreItem(noteId, snapshot, index); },
    });
  };

  const [activeTabId, setActiveTabId] = useState<string>(() => cats.categories[0]?.id ?? UNSORTED_ID);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [tabDraft, setTabDraft] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');

  // Notes under a category the list no longer knows (deleted, or created on
  // another device) are shown under a virtual Unsorted chip, never hidden.
  const tabOf = (n: StickyNote) => effectiveCategory(n.category, cats.categories);
  const hasUnsorted = cats.categories.length === 0 || notes.some(n => tabOf(n) === UNSORTED_ID);
  const tabs: Tab[] = hasUnsorted
    ? [...cats.categories, { id: UNSORTED_ID, name: t('library.category.unsorted'), colorIndex: 5 }]
    : cats.categories;

  // Ensure activeTabId is valid
  useEffect(() => {
    if (!tabs.some(tab => tab.id === activeTabId) && tabs.length > 0) setActiveTabId(tabs[0].id);
  }, [tabs, activeTabId]);

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? tabs[0];
  const palette = activeTab ? COLOR_PALETTES[activeTab.colorIndex % COLOR_PALETTES.length] : COLOR_PALETTES[0];

  const config: StyleConfig = {
    ...palette,
    label: activeTab?.name ?? '',
    sublabel: '',
    notePlaceholder: lang === 'zh' ? `在“${activeTab?.name ?? ''}”里新建便签…` : `New note in ${activeTab?.name ?? 'this tab'}…`,
    addItem: t('notes.addItem'),
    confirmDelete: t('notes.confirmDelete'),
  };

  const filtered = notes.filter(n => tabOf(n) === (activeTab?.id ?? ''));

  const handleAddNote = () => {
    if (!newNoteTitle.trim() || !activeTab) return;
    addNote(newNoteTitle.trim(), activeTab.id);
    setNewNoteTitle('');
  };

  const handleAddTab = () => {
    const id = crypto.randomUUID();
    const name = t('library.category.defaultName');
    cats.add(id, name);
    setActiveTabId(id);
    setEditingTabId(id);
    setTabDraft(name);
  };

  const handleRenameTab = (id: string) => {
    if (tabDraft.trim()) cats.rename(id, tabDraft);
    setEditingTabId(null);
  };

  // Deleting a category never deletes notes: they move to the next category
  // (or Unsorted when none is left).
  const handleDeleteTab = (id: string) => {
    const target = fallbackCategoryId(cats.categories, id);
    if (notes.some(n => n.category === id)) {
      reassignCategory(id, target);
      const targetName = cats.categories.find(c => c.id === target)?.name ?? t('library.category.unsorted');
      toast(t('library.category.movedNotes').replace('{name}', targetName));
    }
    cats.remove(id);
    if (activeTabId === id) setActiveTabId(target);
  };

  const moveNoteToTab = (noteId: string, tabId: string) => moveNote(noteId, tabId, null);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const overId = String(over.id);
    if (String(active.id).startsWith(TAB_DRAG_PREFIX)) {
      if (!overId.startsWith(CAT_PREFIX)) return;
      const from = cats.categories.findIndex(c => c.id === String(active.id).slice(TAB_DRAG_PREFIX.length));
      const to = cats.categories.findIndex(c => c.id === overId.slice(CAT_PREFIX.length));
      if (from >= 0 && to >= 0 && from !== to) cats.move(from, to);
      return;
    }
    const noteId = String(active.id);
    const note = notes.find(n => n.id === noteId);
    if (!note || overId === noteId) return;

    if (overId.startsWith(CAT_PREFIX)) {
      const target = overId.slice(CAT_PREFIX.length);
      if (target !== tabOf(note)) moveNoteToTab(noteId, target);
      return;
    }
    const from = filtered.findIndex(n => n.id === noteId);
    const to = filtered.findIndex(n => n.id === overId);
    if (from < 0 || to < 0) return;
    moveNote(noteId, note.category, from < to ? { after: overId } : { before: overId });
  };

  const nameOf = (id: string) => {
    if (id.startsWith(TAB_DRAG_PREFIX)) return tabs.find(tab => tab.id === id.slice(TAB_DRAG_PREFIX.length))?.name ?? '';
    if (id.startsWith(CAT_PREFIX)) return tabs.find(tab => tab.id === id.slice(CAT_PREFIX.length))?.name ?? '';
    return notes.find(n => n.id === id)?.title || (lang === 'zh' ? '便签' : 'Note');
  };
  const a11y = libraryAnnouncements(t, nameOf);

  const renderMoveMenu = (note: StickyNote) => {
    const here = tabOf(note);
    const targets = tabs.filter(tab => tab.id !== here);
    if (targets.length === 0) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('library.moveTo')}
            title={t('library.moveTo')}
            className={cn('flex-shrink-0 -mt-1 p-2 rounded-full transition-colors text-current/40 hover:text-current hover:bg-current/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/35', config.text)}
          >
            <FolderInput size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {targets.map(tab => (
            <DropdownMenuItem key={tab.id} onSelect={() => moveNoteToTab(note.id, tab.id)}>
              {tab.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={a11y}
        onDragStart={pickUpFeedback}
        onDragEnd={handleDragEnd}
      >
        <SheetHeader
          title={titleSlot ?? t('notes.header')}
          subtitle={lang === 'zh' ? '小清单、图片和需要记住的事。' : 'Small lists, images, and things to remember.'}
          secondaryRow={
            <div data-testid="category-chip-row" className="flex flex-wrap items-center gap-1 rounded-2xl glass-thin px-1 py-1.5">
              {tabs.map(tab => {
                const isVirtual = tab.id === UNSORTED_ID;
                return (
                  <CategoryChip
                    key={tab.id}
                    tab={tab}
                    pal={COLOR_PALETTES[tab.colorIndex % COLOR_PALETTES.length]}
                    count={notes.filter(n => tabOf(n) === tab.id).reduce((sum, n) => sum + n.items.filter(it => !it.done).length, 0)}
                    isActive={activeTab?.id === tab.id}
                    isEditing={editingTabId === tab.id}
                    draft={tabDraft}
                    canEdit={!isVirtual}
                    onSelect={() => setActiveTabId(tab.id)}
                    onStartEdit={() => { setEditingTabId(tab.id); setTabDraft(tab.name); }}
                    onDraftChange={setTabDraft}
                    onCommit={() => handleRenameTab(tab.id)}
                    onCancel={() => setEditingTabId(null)}
                    onDelete={() => handleDeleteTab(tab.id)}
                    onCycleColor={() => cats.cycleColor(tab.id)}
                  />
                );
              })}
              {/* Add category */}
              <button
                onClick={handleAddTab}
                className={cn('flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-dashed border-border/85 px-2 py-1 text-muted-foreground/70 transition-colors hover:text-foreground hover:border-border', STICKY_TYPE.tabLabel, SHELL_FOCUS_RING)}
                aria-label={t('library.category.new')}
                title={t('library.category.new')}
              >
                <Plus size={12} />
              </button>
            </div>
          }
        />

        {/* Board — extra bottom padding so last cards clear the composer */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-2">
          {/* Cards — masonry columns, each card sizes to its own content */}
          {filtered.length === 0 ? (
            <div data-testid="notes-empty" className="flex h-full min-h-[50vh] flex-col items-center justify-center gap-3 pb-16 text-center">
              <DoodleNotepad size={40} strokeWidth={1.6} className="text-foreground/50" />
              <p className="font-handwriting text-title2 text-foreground/80">{t('notes.empty')}</p>
            </div>
          ) : (
            <SortableContext items={filtered.map(n => n.id)} strategy={rectSortingStrategy}>
              <div className="[column-gap:1.25rem] [column-width:260px]">
                {filtered.map(note => (
                  <SortableNote key={note.id} id={note.id}>
                    {handle => (
                      <NoteCard
                        note={note}
                        config={config}
                        onAddItem={(text, opts) => addItem(note.id, text, opts)}
                        onRenameItem={(itemId, text) => renameItem(note.id, itemId, text)}
                        onAttachItemLink={(itemId, link) => attachItemLink(note.id, itemId, link)}
                        onRemoveItemLink={(itemId, linkUrl) => removeItemLink(note.id, itemId, linkUrl)}
                        onAttachItemImage={(itemId, image) => attachItemImage(note.id, itemId, image)}
                        onRemoveItemImage={(itemId, image) => removeItemImage(note.id, itemId, image)}
                        onToggleItem={itemId => toggleItem(note.id, itemId)}
                        onDeleteItem={itemId => handleDeleteItem(note.id, itemId)}
                        onDelete={() => handleDeleteNote(note.id)}
                        onRename={title => renameNote(note.id, title)}
                        dragHandle={handle}
                        moveMenu={renderMoveMenu(note)}
                      />
                    )}
                  </SortableNote>
                ))}
              </div>
            </SortableContext>
          )}
        </div>
      </DndContext>

      <div className="flex-shrink-0 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <Composer
          value={newNoteTitle}
          onChange={setNewNoteTitle}
          onSubmit={handleAddNote}
          placeholder={config.notePlaceholder}
          sendLabel={config.notePlaceholder}
          className="mx-auto max-w-[720px]"
        />
      </div>
    </div>
  );
}
