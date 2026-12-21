import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Clock, Image, MapPin, Trash2, X } from 'lucide-react';
import { Composer, ComposerIconButton } from '@/components/composer/Composer';
import { SortablePhotoStrip } from '@/components/composer/SortablePhotoStrip';
import { LocationPopover } from '@/components/LocationPopover';
import { PlaceChipPicker, type PickedPlace } from '@/components/PlaceChipPicker';
import { DoodleTagLabel } from '@/components/DoodleEmoji';
import { useLanguage } from '@/hooks/useLanguage';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META, workTypeLabel, type WorkType, type WorkTypeEntity } from '@/lib/workType';
import { KEEPSAKE_TAG } from '@/lib/momentTags';
import { validatePhotoFile, canAddMorePhotos } from '@/lib/photoValidation';
import { cn } from '@/lib/utils';
import { uniquePhotoList } from './todayHelpers';

/**
 * The one editor for an entry on a day timeline — a Recap moment or a task —
 * used by the Recap stream and the Plan timeline alike (owner: every timeline
 * item is edited the same way). Title, note, start/end time, tags and delete
 * for both; place and photos only for moments (the todos table has no place
 * columns, and task photos would be stored inline in the row).
 */
export type EntryKind = 'moment' | 'todo';

export interface EntryEditorValues {
  title: string;
  note: string;
  location: PickedPlace | null;
  photos: string[];
  tags: string[];
  /** `HH:mm`, or null for no time chips. */
  start: string | null;
  /** `HH:mm`, or '' for no end. */
  end: string;
}

export interface EntryEditorProps {
  kind: EntryKind;
  initial: EntryEditorValues;
  /** Which field takes the caret when the editor opens. */
  focus?: 'title' | 'notes';
  onSave: (values: EntryEditorValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
  placeholder?: string;
  placeOptions?: PickedPlace[];
  onViewOnMap?: (location: { name: string; lat: number; lng: number }) => void;
  /** Moments: a newly added photo's EXIF fills an empty time / place. */
  prefillFromPhotos?: (files: File[], has: { time: boolean; place: boolean }) => Promise<{ time?: string; place?: PickedPlace | null }>;
  /** A tap outside the editor saves it (the Recap card). A sheet passes false. */
  saveOnOutsideClick?: boolean;
  /** The entry's category (work type), saved with the rest on Save. */
  workType?: { entity: WorkTypeEntity; id: string; title?: string; tags?: string[] };
}

const WORK_TYPES: WorkType[] = ['deep', 'shallow', 'admin', 'errand', 'recovery'];

export function EntryEditor({
  kind, initial, focus = 'title', onSave, onCancel, onDelete, placeholder, placeOptions, onViewOnMap,
  prefillFromPhotos, saveOnOutsideClick = true, workType,
}: EntryEditorProps) {
  const { t, lang } = useLanguage();
  const { getWorkType, setWorkType } = useWorkTypes();
  const [initialType] = useState<WorkType | null>(() => (workType ? getWorkType(workType) : null));
  const [type, setType] = useState<WorkType | null>(initialType);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [title, setTitle] = useState(initial.title);
  const [note, setNote] = useState(initial.note);
  const [location, setLocation] = useState<PickedPlace | null>(initial.location);
  const [photos, setPhotos] = useState<string[]>(initial.photos);
  const [tags, setTags] = useState<string[]>(initial.tags);
  const [start, setStart] = useState<string | null>(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [locationOpen, setLocationOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const values = { title, note, location, photos: uniquePhotoList(photos), tags, start, end };
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const typeRef = useRef(type);
  typeRef.current = type;
  const save = () => {
    if (workType && typeRef.current && typeRef.current !== initialType) setWorkType(workType.entity, workType.id, typeRef.current);
    onSave(valuesRef.current);
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // A new line in the title (Enter on a phone, or pasted lines) moves on to the note.
  const setTitleText = useCallback((v: string) => {
    const nl = v.indexOf('\n');
    if (nl === -1) { setTitle(v); return; }
    setTitle(v.slice(0, nl));
    const moved = v.slice(nl + 1);
    setNote(prev => [moved, prev ?? ''].filter(Boolean).join('\n'));
    requestAnimationFrame(() => {
      const el = noteRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(moved.length, moved.length);
    });
  }, []);

  // The note line grows with what is written (long notes wrap, never scroll inside a tiny box).
  useLayoutEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [note]);

  // Opening the editor from a note puts the caret at the end of the note;
  // from anywhere else, at the end of the title.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = focus === 'notes' ? noteRef.current : titleRef.current;
      if (!el) return;
      const pos = el.value.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
    return () => cancelAnimationFrame(id);
  }, [focus]);

  // Click outside saves, through the same save as the Save button (so time edits aren't dropped).
  useEffect(() => {
    if (!saveOnOutsideClick) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest('[data-edit-popover="true"]')) return;
      if (rootRef.current && !rootRef.current.contains(target as Node)) saveRef.current();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [saveOnOutsideClick]);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    // Clear before validation/read so rejected files and retries never stick.
    e.currentTarget.value = '';
    if (!files.length) return;
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!canAddMorePhotos(photos.length, validFiles.length)) return;
    if (prefillFromPhotos) {
      void prefillFromPhotos(validFiles, { time: start !== null, place: location !== null }).then(fill => {
        if (fill.time) setStart(prev => prev ?? fill.time!);
        if (fill.place) setLocation(prev => prev ?? fill.place!);
      }).catch(() => {});
    }
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) setPhotos(prev => uniquePhotoList([...prev, dataUrl]));
      };
      reader.readAsDataURL(file);
    });
  };

  const removePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };

  return (
    <div ref={rootRef} data-edit-popover="true">
      <Composer
        value={title}
        onChange={setTitleText}
        onSubmit={save}
        canSubmit
        sendLabel={lang === 'zh' ? '保存' : 'Save'}
        sendIcon={<Check size={18} strokeWidth={2.6} />}
        autoFocus
        textareaRef={titleRef}
        testId={kind === 'todo' ? 'recap-todo-edit-text' : 'moment-edit-text'}
        ariaLabel={kind === 'todo' ? (lang === 'zh' ? '编辑任务' : 'Edit task') : (lang === 'zh' ? '编辑记录' : 'Edit moment')}
        placeholder={placeholder}
        maxRows={{ phone: 8, desktop: 12 }}
        onPaste={(e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of Array.from(items)) {
            if (kind === 'moment' && item.type.startsWith('image/')) {
              e.preventDefault();
              const file = item.getAsFile();
              if (!file) continue;
              const reader = new FileReader();
              reader.onload = (ev) => {
                const dataUrl = ev.target?.result as string;
                if (dataUrl) setPhotos(prev => uniquePhotoList([...prev, dataUrl]));
              };
              reader.readAsDataURL(file);
            }
          }
        }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}
        below={(
          <div className="space-y-2">
            {/* The note, always visible under the title: the same quiet "Write a note…" line as a task's editor. */}
            <textarea
              ref={noteRef}
              data-testid={kind === 'todo' ? 'recap-todo-note-input' : 'moment-edit-note'}
              value={note ?? ''}
              onChange={e => setNote(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
              }}
              rows={1}
              aria-label={lang === 'zh' ? '备注' : 'Note'}
              placeholder={t('recap.notePlaceholder')}
              className="block w-full resize-none overflow-hidden break-words border-0 bg-transparent p-0 font-handwriting leading-relaxed text-foreground/85 placeholder:text-muted-foreground/55 focus:outline-none"
              style={{ fontSize: '16px' }}
            />
            {/* Same strip size as the view card's photo row. */}
            {photos.length > 0 && (
              <SortablePhotoStrip photos={photos} onReorder={setPhotos} onRemove={removePhoto} size="lg" />
            )}
            {(location || start !== null || type || tags.some(tag => tag !== KEEPSAKE_TAG)) && <div className="flex flex-wrap items-center gap-2">
              {start !== null && (
                // Chips look like the place chip; the native time input sits invisibly on top so iOS still shows its wheel.
                <>
                  <label className="relative inline-flex h-7 items-center gap-1.5 rounded-full bg-[hsl(var(--surface-inset))] px-2.5 text-footnote tabular-nums text-foreground">
                    <Clock size={12} className="flex-shrink-0 text-muted-foreground" />
                    <span>{start}</span>
                    <input
                      type="time"
                      value={start}
                      onChange={e => e.target.value && setStart(e.target.value)}
                      aria-label={lang === 'zh' ? '开始时间' : 'Start time'}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                  <label className={cn(
                    'relative inline-flex h-7 items-center rounded-full px-2.5 text-footnote tabular-nums',
                    end ? 'bg-[hsl(var(--surface-inset))] text-foreground' : 'bg-[hsl(var(--surface-inset))]/60 text-muted-foreground',
                  )}>
                    <span>{end || (lang === 'zh' ? '+ 结束' : '+ End')}</span>
                    <input
                      type="time"
                      value={end}
                      onChange={e => setEnd(e.target.value)}
                      aria-label={lang === 'zh' ? '结束时间' : 'End time'}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </>
              )}
              {location && (
                <div className="flex h-7 items-center gap-1 rounded-full bg-primary/10 pl-2.5 pr-1 text-footnote">
                  <PlaceChipPicker
                    testId="edit-place-picker"
                    current={location}
                    options={placeOptions ?? []}
                    lang={lang}
                    onSelect={setLocation}
                    onClear={() => setLocation(null)}
                    onSearchNew={() => setLocationOpen(true)}
                    onViewOnMap={onViewOnMap ? () => onViewOnMap({ name: location.name, lat: location.lat, lng: location.lng }) : undefined}
                  >
                    <button type="button" data-testid="edit-place-chip" className="flex min-w-0 items-center gap-1.5 py-1" title={lang === 'zh' ? '换个地点' : 'Change place'}>
                      <MapPin size={12} className="flex-shrink-0 text-primary/80" />
                      <span className="max-w-[55vw] truncate sm:max-w-[220px]">{location.name}</span>
                    </button>
                  </PlaceChipPicker>
                  <button type="button" onClick={() => setLocation(null)} className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground" aria-label={lang === 'zh' ? '去掉地点' : 'Remove place'}>
                    <X size={12} />
                  </button>
                </div>
              )}
              {type && (
                <div className="relative">
                  <button
                    type="button"
                    data-testid="entry-edit-category"
                    aria-haspopup="menu"
                    aria-expanded={typeMenuOpen}
                    aria-label={`${lang === 'zh' ? '类别' : 'Category'}: ${workTypeLabel(type, lang)}`}
                    onClick={() => setTypeMenuOpen(o => !o)}
                    className="inline-flex h-7 items-center rounded-full px-2.5 text-footnote font-medium"
                    style={{ color: WORK_TYPE_META[type].color, backgroundColor: `${WORK_TYPE_META[type].color}24` }}
                  >
                    {workTypeLabel(type, lang)}
                  </button>
                  {typeMenuOpen && (
                    <div role="menu" className="absolute left-0 top-full z-20 mt-1.5 min-w-[160px] rounded-2xl border border-border bg-card p-1.5 shadow-xl">
                      {WORK_TYPES.map(option => (
                        <button
                          key={option}
                          type="button"
                          role="menuitemradio"
                          aria-checked={type === option}
                          onClick={() => { setType(option); setTypeMenuOpen(false); }}
                          className={cn('flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-footnote', type === option ? 'bg-secondary/70' : 'hover:bg-secondary/50')}
                        >
                          <span className="font-medium" style={{ color: WORK_TYPE_META[option].color }}>{workTypeLabel(option, lang)}</span>
                          {type === option && <Check size={12} className="text-muted-foreground" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {tags.map((tag, ti) => tag === KEEPSAKE_TAG ? null : (
                <span key={ti} className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-footnote text-primary">
                  <DoodleTagLabel tag={tag} className="text-caption2" />
                  <button type="button" onClick={() => setTags(prev => prev.filter((_, i) => i !== ti))} aria-label={lang === 'zh' ? '去掉标签' : 'Remove tag'}><X size={10} /></button>
                </span>
              ))}
            </div>}
          </div>
        )}
        leading={
          <>
            {kind === 'moment' && (
              <>
                <ComposerIconButton onClick={() => fileRef.current?.click()} ariaLabel={lang === 'zh' ? '添加照片' : 'Add photo'} testId="moment-edit-photo">
                  <Image size={17} />
                </ComposerIconButton>
                <ComposerIconButton onClick={() => setLocationOpen(true)} active={!!location} ariaLabel={lang === 'zh' ? '地点' : 'Place'}>
                  <MapPin size={17} />
                </ComposerIconButton>
              </>
            )}
          </>
        }
        trailing={
          <>
            {onDelete && (
              <ComposerIconButton onClick={onDelete} ariaLabel={lang === 'zh' ? '删除' : 'Delete'} className="hover:!text-destructive" testId="entry-edit-delete">
                <Trash2 size={16} />
              </ComposerIconButton>
            )}
            <ComposerIconButton onClick={onCancel} ariaLabel={lang === 'zh' ? '取消' : 'Cancel'}>
              <X size={18} />
            </ComposerIconButton>
          </>
        }
      />
      {kind === 'moment' && <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleFile} className="hidden" />}
      {kind === 'moment' && locationOpen && (
        <LocationPopover
          presentation="sheet"
          mapCenter={location}
          onSelect={(loc) => { setLocation(loc); setLocationOpen(false); }}
          onClose={() => setLocationOpen(false)}
        />
      )}
    </div>
  );
}
