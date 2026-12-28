import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { parseISO } from 'date-fns';
import { toast } from 'sonner';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Button } from '@/components/ui/button';
import { LocationPopover } from '@/components/LocationPopover';
import { StorageImage } from '@/components/StorageImage';
import { AboutTodaySplit } from '@/components/today/AboutTodaySplit';
import type { DaySplitResult } from '@/lib/daySplit';
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/use-mobile';
import { useLanguage } from '@/hooks/useLanguage';
import { useDateLocale } from '@/hooks/useDateLocale';
import type { CapturePlace } from '@/lib/capturePlace';
import {
  MAX_GROUP_PHOTOS, groupSpan, mergeWithPrevious, momentFieldsForGroup, movePhoto, removePhoto, splitAt,
  type BatchGroup,
} from '@/lib/photoBatch';
import { cn } from '@/lib/utils';
import type { PhotoBatch } from '@/hooks/usePhotoBatchOffer';

// Sort a night's photos into moments. The batch was read locally (EXIF time
// and GPS); this sheet has one job: confirm the groups and save. Photos first,
// the UI recedes (owner: "简洁为上", Apple Photos): a title with the count, then
// per moment one quiet line (time · place) over a row of thumbnails. Merging and
// a line of words sit behind the moment's ⋯. Nothing is written until "Save",
// which adds the moments one by one through the normal moment path and keeps
// any that failed on screen.

export interface BatchMomentInput {
  date: string;
  text?: string;
  photos: string[];
  location?: CapturePlace;
  timer_started_at: string | null;
  timer_ended_at: string | null;
  timer_seconds: number | null;
}

export interface PhotoBatchSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  batch: PhotoBatch | null;
  /** Names a coordinate (known place within 60 m, else reverse geocoding). Called once per place. */
  nameCoords: (coords: { lat: number; lng: number }) => Promise<CapturePlace | null>;
  onAddMoment: (data: BatchMomentInput) => Promise<{ id: string } | undefined> | void;
  /** Some moments were saved (the sheet keeps any that failed). */
  onSaved?: (saved: { dates: string[]; remaining: BatchGroup[] }) => void;
}

const coordKey = (c: { lat: number; lng: number }) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;

/** A soft rounded fill: the actions that appear only after tapping a photo or ⋯. */
const CHIP = 'inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 font-handwriting text-subhead text-foreground/85 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-40';

/** The moment's line: reads as a muted line of text, tap to edit; grows so a split caption is never cut. */
function CaptionField({ value, onChange, onBlur, autoFocus, disabled, placeholder, label }: {
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  placeholder: string;
  label: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      data-testid="batch-caption"
      value={value}
      disabled={disabled}
      autoFocus={autoFocus}
      rows={1}
      onChange={e => onChange(e.currentTarget.value.replace(/\n/g, ' '))}
      onBlur={onBlur}
      placeholder={placeholder}
      aria-label={label}
      maxLength={280}
      className="mt-0.5 block w-full resize-none overflow-hidden rounded-sm bg-transparent p-0 text-subhead leading-relaxed text-muted-foreground placeholder:text-muted-foreground/60 focus:text-foreground focus-visible:outline-none disabled:opacity-50"
    />
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function useObjectUrls(files: ReadonlyMap<string, File> | undefined) {
  const urls = useMemo(() => {
    const out = new Map<string, string>();
    if (!files || typeof URL.createObjectURL !== 'function') return out;
    files.forEach((file, id) => out.set(id, URL.createObjectURL(file)));
    return out;
  }, [files]);
  useEffect(() => () => {
    if (typeof URL.revokeObjectURL === 'function') urls.forEach(u => URL.revokeObjectURL(u));
  }, [urls]);
  return urls;
}

export function PhotoBatchSheet({ open, onOpenChange, ...rest }: PhotoBatchSheetProps) {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const title = t('batch.title');
  const body = rest.batch ? (
    <PhotoBatchBody key={[...rest.batch.files.keys()].join('|')} Title={isMobile ? DrawerTitle : DialogTitle} onClose={() => onOpenChange(false)} {...rest} batch={rest.batch} />
  ) : null;

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
        <DrawerContent
          data-testid="photo-batch-sheet"
          aria-label={title}
          className="z-[200] max-h-[90dvh] rounded-t-[22px] border-border/60 bg-[hsl(var(--toolbar-background))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          overlayClassName="z-[190] bg-black/50"
        >
          {body}
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="z-[190] bg-black/50 backdrop-blur-none" />
        <DialogPrimitive.Content
          data-testid="photo-batch-sheet"
          aria-label={title}
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[200] flex max-h-[85dvh] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border/60 bg-[hsl(var(--toolbar-background))] outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
        >
          {body}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

function PhotoBatchBody({ batch, Title, onClose, nameCoords, onAddMoment, onSaved }: Omit<PhotoBatchSheetProps, 'open' | 'onOpenChange' | 'batch'> & {
  batch: PhotoBatch;
  Title: typeof DialogTitle | typeof DrawerTitle;
  onClose: () => void;
}) {
  const { t, lang } = useLanguage();
  const { formatDate } = useDateLocale();
  const [groups, setGroups] = useState<BatchGroup[]>(batch.groups);
  const [picked, setPicked] = useState<string | null>(null);
  const [places, setPlaces] = useState<Record<string, CapturePlace | null>>({});
  const [progress, setProgress] = useState<{ i: number; n: number } | null>(null);
  const [failed, setFailed] = useState(0);
  // A place the person chose for a moment (its photos had none, or it could not be named).
  const [manualPlaces, setManualPlaces] = useState<Record<string, CapturePlace>>({});
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  // The moment whose ⋯ is open, and the one whose line is being written.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  // Captions the split filled in (a later split may replace them; the person's own never).
  const [splitFilled, setSplitFilled] = useState<Record<string, string>>({});
  // A place the person named for a moment in "About today".
  const [placeHints, setPlaceHints] = useState<Record<string, string>>({});
  const thumbs = useObjectUrls(batch.files);
  const placeJobs = useRef(new Map<string, Promise<CapturePlace | null>>());
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  // One lookup per distinct place (not per photo); a failed lookup just leaves the place empty.
  const placeFor = (c: { lat: number; lng: number }) => {
    const key = coordKey(c);
    let job = placeJobs.current.get(key);
    if (!job) {
      job = nameCoords(c).catch(() => null);
      placeJobs.current.set(key, job);
      void job.then(p => { if (mounted.current) setPlaces(prev => ({ ...prev, [key]: p })); });
    }
    return job;
  };
  useEffect(() => {
    for (const g of groups) {
      const gps = groupSpan(g).gps;
      if (gps) void placeFor(gps);
    }
    // placeFor is stable in effect (it reads refs); groups drive new lookups.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]);

  const saving = progress !== null;

  const applySplit = (result: DaySplitResult, text: string) => {
    const filled: Record<string, string> = { ...splitFilled };
    const hints: Record<string, string> = {};
    let captions = result.captions;
    // Nothing fitted anywhere: keep the person's words on the first moment rather than lose them.
    if (captions.every(c => !c) && groups.length) captions = [text.slice(0, 200), ...captions.slice(1)];
    setGroups(groups.map((g, i) => {
      const next = captions[i];
      const place = result.places[i];
      if (place) hints[g.id] = place;
      const mine = g.caption.trim() && filled[g.id] !== g.caption;
      if (!next || mine) return g;
      filled[g.id] = next;
      return { ...g, caption: next };
    }));
    setSplitFilled(filled);
    setPlaceHints(hints);
  };
  const edit = (next: BatchGroup[]) => { setGroups(next); setPicked(null); setMenuFor(null); setFailed(0); };
  const n = groups.length;

  const save = async () => {
    if (saving || n === 0) return;
    const remaining: BatchGroup[] = [];
    const dates: string[] = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      setProgress({ i: i + 1, n: groups.length });
      try {
        const photos = await Promise.all(g.photos.map(p => fileToDataUrl(batch.files.get(p.id)!)));
        // Only the photos' own GPS or the person's choice: never the device's current position.
        const gps = groupSpan(g).gps;
        const location = manualPlaces[g.id] ?? (gps ? await placeFor(gps) : null);
        const fields = momentFieldsForGroup(g);
        const saved = await onAddMoment({ ...fields, photos, ...(location ? { location } : {}) });
        if (saved && saved.id) dates.push(fields.date);
        else remaining.push(g);
      } catch {
        remaining.push(g);
      }
    }
    if (!mounted.current) return;
    setProgress(null);
    if (dates.length) {
      toast.success(t(dates.length === 1 ? 'batch.savedOne' : 'batch.savedMany').replace('{n}', String(dates.length)));
      onSaved?.({ dates, remaining });
    }
    if (remaining.length) {
      setGroups(remaining);
      setFailed(remaining.length);
      return;
    }
    onClose();
  };

  return (
    <div data-testid="photo-batch" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <Title data-testid="batch-title" className="font-handwriting text-title3 font-normal text-foreground">
          {t(n === 1 ? 'batch.titleOne' : 'batch.titleMany').replace('{n}', String(n))}
        </Title>
        <button
          type="button"
          data-testid="batch-close"
          onClick={onClose}
          disabled={saving}
          aria-label={t('batch.cancel')}
          className="-mr-2 inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-40"
        >
          <X size={20} aria-hidden />
        </button>
      </div>

      {/* pb: the last moment scrolls fully clear of the footer. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
      <AboutTodaySplit
        disabled={saving}
        groups={groups.map((g, index) => {
          const span = groupSpan(g);
          const shown = manualPlaces[g.id] ?? (span.gps ? places[coordKey(span.gps)] : null);
          return { index, start: span.start, end: span.end, place: shown?.name ?? null, photos: g.photos.length };
        })}
        onSplit={applySplit}
      />
      <ol className="mt-4 space-y-8">
        {groups.map((g, gi) => {
          const span = groupSpan(g);
          const photoPlace = span.gps ? places[coordKey(span.gps)] : null;
          const place = manualPlaces[g.id] ?? photoPlace;
          // Still naming the photos' place: say nothing yet. No GPS, or no name for it: offer to add one.
          const placePending = !manualPlaces[g.id] && !!span.gps && photoPlace === undefined;
          // A place they named in "About today", offered only where the photos gave none.
          const hint = !place?.name ? placeHints[g.id] : undefined;
          const prevDate = gi > 0 ? groupSpan(groups[gi - 1]).dateKey : null;
          const showDate = gi === 0 ? groups.some(o => groupSpan(o).dateKey !== span.dateKey) : prevDate !== span.dateKey;
          const time = span.untimed ? t('batch.noTime') : span.start;
          const pickedIndex = g.photos.findIndex(p => p.id === picked);
          const menuOpen = menuFor === g.id;
          const showCaption = !!g.caption || writing === g.id;
          return (
            <li key={g.id} data-testid="batch-group">
              {showDate && (
                <p data-testid="batch-group-date" className="pb-0.5 text-footnote text-muted-foreground">
                  {formatDate(parseISO(span.dateKey), lang === 'zh' ? 'M月d日 EEEE' : 'EEEE, MMM d')}
                </p>
              )}
              {/* One quiet line: time · place, and the moment's ⋯. Never wraps (the place truncates). */}
              <div className="flex min-h-9 items-center gap-1.5 text-subhead">
                <span
                  data-testid="batch-group-time"
                  title={span.weak ? t('batch.weakTime') : undefined}
                  className="whitespace-nowrap tabular-nums text-foreground"
                >
                  {span.weak && <span aria-hidden>≈</span>}{time}
                </span>
                {!placePending && (
                  <>
                    <span aria-hidden className="text-muted-foreground/60">·</span>
                    {hint ? (
                      <button
                        type="button"
                        data-testid="batch-place-hint-use"
                        disabled={saving}
                        onClick={() => {
                          // The photos' own position under the name they gave; without GPS, pick it on the map.
                          if (span.gps) setManualPlaces(prev => ({ ...prev, [g.id]: { name: hint, lat: span.gps!.lat, lng: span.gps!.lng, category: 'other' } }));
                          else setPickingFor(g.id);
                        }}
                        className="min-w-0 truncate rounded-sm text-left text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                      >
                        {t('batch.placeHintAdd').replace('{place}', hint)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={place?.name ? 'batch-group-place' : 'batch-add-place'}
                        disabled={saving}
                        aria-expanded={pickingFor === g.id}
                        onClick={() => setPickingFor(pickingFor === g.id ? null : g.id)}
                        className={cn(
                          'min-w-0 truncate rounded-sm text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                          place?.name ? 'text-foreground/80' : 'text-muted-foreground',
                        )}
                      >
                        {place?.name ?? t('batch.addPlace')}
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  data-testid="batch-more"
                  disabled={saving}
                  aria-expanded={menuOpen}
                  aria-label={t('batch.more')}
                  onClick={() => setMenuFor(menuOpen ? null : g.id)}
                  className="-mr-2 ml-auto inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-40"
                >
                  <MoreHorizontal size={18} aria-hidden />
                </button>
              </div>
              {menuOpen && (
                <div data-testid="batch-moment-actions" className="mb-1 flex flex-wrap gap-2">
                  {!showCaption && (
                    <button type="button" data-testid="batch-add-caption" onClick={() => { setWriting(g.id); setMenuFor(null); }} className={CHIP}>{t('batch.addLine')}</button>
                  )}
                  {gi > 0 && (
                    <button type="button" data-testid="batch-merge-up" onClick={() => edit(mergeWithPrevious(groups, gi))} className={CHIP}>{t('batch.mergeUp')}</button>
                  )}
                </div>
              )}
              {showCaption && (
                <CaptionField
                  value={g.caption}
                  disabled={saving}
                  autoFocus={writing === g.id}
                  onChange={v => setGroups(prev => prev.map(o => (o.id === g.id ? { ...o, caption: v } : o)))}
                  onBlur={() => setWriting(w => (w === g.id ? null : w))}
                  placeholder={t('batch.caption')}
                  label={`${t('batch.caption')} ${time}`}
                />
              )}
              {pickingFor === g.id && (
                <LocationPopover
                  presentation="popover"
                  className="mt-2 max-w-none"
                  mapCenter={span.gps ?? null}
                  centerSource="photo"
                  onSelect={loc => { setManualPlaces(prev => ({ ...prev, [g.id]: loc })); setPickingFor(null); }}
                  onClose={() => setPickingFor(null)}
                />
              )}

              {/* Photos first: one row of even rounded thumbnails, sideways when there are many. */}
              <div data-testid="batch-photo-grid" className="-mx-5 mt-2 flex gap-1.5 overflow-x-auto overscroll-x-contain px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {g.photos.map((p, pi) => (
                  <button
                    key={p.id}
                    type="button"
                    data-testid="batch-photo"
                    aria-pressed={picked === p.id}
                    aria-label={`${t('batch.photoLabel').replace('{i}', String(pi + 1)).replace('{n}', String(g.photos.length))}${p.time ? `, ${p.time}` : ''}`}
                    disabled={saving}
                    onClick={() => setPicked(picked === p.id ? null : p.id)}
                    className={cn(
                      'relative h-28 w-28 flex-shrink-0 overflow-hidden rounded-xl bg-muted/40 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-95',
                      picked === p.id && 'ring-2 ring-primary',
                    )}
                  >
                    {thumbs.get(p.id) && <StorageImage src={thumbs.get(p.id)!} alt="" className="h-full w-full object-cover" draggable={false} />}
                  </button>
                ))}
              </div>

              {pickedIndex >= 0 && (
                <div data-testid="batch-photo-actions" className="mt-2 flex flex-wrap gap-2">
                  {gi > 0 && (
                    <button type="button" data-testid="batch-to-prev" disabled={groups[gi - 1].photos.length >= MAX_GROUP_PHOTOS} onClick={() => edit(movePhoto(groups, gi, pickedIndex, -1))} className={CHIP}>{t('batch.toPrev')}</button>
                  )}
                  {gi < n - 1 && (
                    <button type="button" data-testid="batch-to-next" disabled={groups[gi + 1].photos.length >= MAX_GROUP_PHOTOS} onClick={() => edit(movePhoto(groups, gi, pickedIndex, 1))} className={CHIP}>{t('batch.toNext')}</button>
                  )}
                  {pickedIndex > 0 && (
                    <button type="button" data-testid="batch-split" onClick={() => edit(splitAt(groups, gi, pickedIndex))} className={CHIP}>{t('batch.splitHere')}</button>
                  )}
                  <button type="button" data-testid="batch-remove" onClick={() => edit(removePhoto(groups, gi, pickedIndex))} className={CHIP}>{t('batch.leaveOut')}</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      </div>

      <div className="px-5 pt-3">
        {failed > 0 && !saving && (
          <p data-testid="batch-failed" role="status" className="pb-2 text-center text-footnote text-destructive">{t('batch.failed').replace('{n}', String(failed))}</p>
        )}
        <Button type="button" data-testid="batch-save" className="h-12 w-full" onClick={() => void save()} disabled={saving || n === 0}>
          {progress
            ? t('batch.saving').replace('{i}', String(progress.i)).replace('{n}', String(progress.n))
            : t('batch.save')}
        </Button>
      </div>
    </div>
  );
}

export default PhotoBatchSheet;
