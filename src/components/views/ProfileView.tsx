import { ReactNode, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { DoodleChevron, DoodleSettings } from '@/components/DoodleIcons';
import { WashiTape, printTiltFor, profileTodayNote } from '@/components/profile/journalBits';
import { isKeepsakeMoment } from '@/lib/momentTags';
import { DoodleUnderline } from '@/components/DoodleCircle';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { StorageImage } from "@/components/StorageImage";
import { SettingsPanel } from '@/components/profile/SettingsPanel';
import { useBackToClose } from '@/hooks/useBackToClose';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { localDay } from '@/lib/recentDigest';
import { formatShortDateValue } from '@/lib/timeFormat';

interface ProfileViewProps {
  stats: {
    daysRecorded: number;
    momentsCaptured: number;
    placesVisited: number;
    tasksDone: number;
  };
  moments: Moment[];
  todos?: Todo[];
  importedEvents?: ImportedEvent[];
  /** Opens the keepsakes (postmark) collection page. */
  onOpenCollection?: () => void;
}

const shortDate = formatShortDateValue;

/** Group already-sorted items by a key, keeping first-seen order. */
function groupInOrder<T>(items: T[], keyOf: (item: T) => string): Array<{ key: string; items: T[] }> {
  const out: Array<{ key: string; items: T[] }> = [];
  const index = new Map<string, number>();
  items.forEach(item => {
    const key = keyOf(item);
    const at = index.get(key);
    if (at === undefined) {
      index.set(key, out.length);
      out.push({ key, items: [item] });
    } else out[at].items.push(item);
  });
  return out;
}

function monthTitle(key: string, zh: boolean): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return zh ? `${y}年${m}月` : format(new Date(y, m - 1, 1), 'MMMM yyyy');
}

/**
 * Me: who you are, your photos and your collection, then Settings. Owner
 * (2026-12-28): Profile and Settings were "very redundant". Everything that has
 * a home elsewhere left this page: the cover (it is the Day header image, set
 * in Settings), Activity / Year (Calendar › Year), Coming up (Upcoming on Day),
 * Recent (Calendar and Day › Recap), Look back (Day › Recap's replay and
 * On this day).
 */
export function ProfileView({ stats, moments, todos = [], importedEvents = [], onOpenCollection }: ProfileViewProps) {
  const { profile } = useProfile();
  const { lang, t } = useLanguage();
  const zh = lang === 'zh';

  const [page, setPage] = useState<'profile' | 'settings'>('profile');
  const [lightboxPhotos, setLightboxPhotos] = useState<string[] | null>(null);
  const [albumOpen, setAlbumOpen] = useState(false);
  // Settings and the photo album are pages over Me: Back (browser, phone
  // swipe, the back word) returns to Me, one level.
  useBackToClose({ field: 'eolProfilePage', openKey: page === 'profile' ? null : page, close: () => setPage('profile') });
  useBackToClose({ field: 'eolProfileAlbum', openKey: albumOpen ? 'album' : null, close: () => setAlbumOpen(false) });

  const daysRecorded = useMemo(() => {
    const recordedDays = new Set<string>();
    moments.forEach(moment => recordedDays.add(moment.date));
    todos.forEach(todo => {
      if (!todo.date.startsWith('_due_')) recordedDays.add(todo.date);
    });
    importedEvents.forEach(event => {
      const parsed = new Date(event.start_time);
      if (Number.isFinite(parsed.getTime())) recordedDays.add(format(parsed, 'yyyy-MM-dd'));
    });
    return Math.max(stats.daysRecorded, recordedDays.size);
  }, [importedEvents, moments, stats.daysRecorded, todos]);

  const recentPhotos = useMemo(() => {
    const seen = new Set<string>();
    const out: { url: string; date: string; momentText: string }[] = [];
    // Real photos only: a keepsake's cut-out is sticker art and lives in the Collection.
    [...moments]
      .filter(m => !isKeepsakeMoment(m.tags))
      .sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime())
      .forEach(m => {
        m.photos?.forEach(url => {
          if (!url || seen.has(url)) return;
          seen.add(url);
          out.push({ url, date: m.createdAt || m.date, momentText: momentTitle(m.text) || m.emoji || '' });
        });
      });
    return out;
  }, [moments]);

  const photosByMonth = useMemo(() => groupInOrder(recentPhotos, p => localDay(p.date).slice(0, 7)), [recentPhotos]);

  if (page === 'settings') {
    return <SettingsPanel moments={moments} onBack={() => setPage('profile')} />;
  }

  const displayTitle = profile?.display_name || (zh ? '我' : 'Me');
  const todayNote = profileTodayNote({ days: daysRecorded }, lang);
  const sectionLink = 'inline-flex min-h-[44px] items-center gap-0.5 font-handwriting text-subhead text-muted-foreground transition-colors hover:text-foreground';

  return (
    <div className="flex-1 w-full overflow-y-auto px-4 pb-14 pt-6 sm:px-5 lg:px-7">
      <div className="mx-auto max-w-[760px] space-y-8">
        {/* Who: avatar, name, one quiet line. Editing lives in Settings only. */}
        <section data-testid="profile-hero" className="flex items-center gap-4 px-1">
          <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-full bg-secondary">
            {profile?.avatar_url ? (
              <StorageImage src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-title1">🌱</span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="break-words font-serif text-title2 text-foreground">{displayTitle}</h1>
            {todayNote && (
              <p data-testid="profile-summary" className="mt-0.5 font-handwriting text-subhead text-muted-foreground">
                {todayNote}
              </p>
            )}
          </div>
        </section>

        {recentPhotos.length > 0 && (
          <Section
            title={zh ? '照片' : 'Photos'}
            action={
              <button type="button" onClick={() => setAlbumOpen(true)} className={sectionLink}>
                {zh ? `全部 ${recentPhotos.length}` : `All ${recentPhotos.length}`} <DoodleChevron size={14} />
              </button>
            }
          >
            {/* A few small prints, each taped down at its own slight lean, overlapping a little. */}
            <div className="-mx-4 overflow-x-auto px-5 no-scrollbar sm:-mx-5 sm:px-6">
              <div data-testid="profile-photo-prints" className="flex items-start pb-1 pr-4 pt-3">
                {recentPhotos.slice(0, 20).map((photo, i) => {
                  const tilt = printTiltFor(photo.url);
                  return (
                    <button
                      key={photo.url}
                      type="button"
                      data-testid="profile-photo-print"
                      onClick={() => setLightboxPhotos([photo.url])}
                      title={`${shortDate(photo.date, lang)}${photo.momentText ? ' · ' + photo.momentText : ''}`}
                      aria-label={`${shortDate(photo.date, lang)}${photo.momentText ? ' · ' + photo.momentText : ''}`}
                      className={cn(
                        'recap-card relative flex-shrink-0 p-1 pb-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                        i > 0 && '-ml-1.5',
                      )}
                      style={{ transform: `rotate(${tilt}deg)`, zIndex: i % 3 }}
                    >
                      <WashiTape className="-top-2 left-1/2 -ml-3 !h-3 !w-6" rotate={tilt > 0 ? -5 : 5} />
                      <StorageImage src={photo.url} alt="" loading="lazy" className="h-[76px] w-[76px] rounded-[1px] bg-secondary/40 object-cover" />
                    </button>
                  );
                })}
              </div>
            </div>
          </Section>
        )}

        {/* The keepsakes page and Settings: two plain lines, one tap each. */}
        <div className="px-1">
          {onOpenCollection && (
            <h2>
              <button type="button" data-testid="profile-collection" onClick={onOpenCollection} className="flex min-h-[48px] w-full items-center gap-1 text-left font-handwriting text-title3 text-foreground transition-colors hover:text-primary">
                <span className="flex-1">{t('collection.title')}</span>
                <DoodleChevron size={16} className="text-muted-foreground" />
              </button>
            </h2>
          )}
          {/* pm-17: Settings is the page's last line, in plain sight (not a gear on a photo). */}
          <button
            type="button"
            data-testid="profile-settings-row"
            onClick={() => setPage('settings')}
            className="flex min-h-[48px] w-full items-center gap-2.5 text-left font-handwriting text-title3 text-foreground transition-colors hover:text-primary"
          >
            <DoodleSettings size={20} strokeWidth={1.8} className="shrink-0 text-muted-foreground" />
            <span className="flex-1">{zh ? '设置' : 'Settings'}</span>
            <DoodleChevron size={16} className="text-muted-foreground" />
          </button>
        </div>
      </div>

      {lightboxPhotos && (
        <PhotoLightbox photos={lightboxPhotos} onClose={() => setLightboxPhotos(null)} closeLabel={zh ? '关闭' : 'Close'} />
      )}

      {albumOpen && (
        <div className="fixed inset-0 z-[250] flex flex-col bg-background pt-[env(safe-area-inset-top)] animate-fade-in">
          <div className="flex items-center justify-between border-b border-border/45 px-4 py-3">
            <h2 className="text-headline text-foreground">
              {zh ? `照片 · ${recentPhotos.length}` : `Photos · ${recentPhotos.length}`}
            </h2>
            <button
              type="button"
              onClick={() => setAlbumOpen(false)}
              aria-label={zh ? '关闭' : 'Close'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary/60 text-foreground"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-1 pb-6">
            {photosByMonth.map(group => (
              <section key={group.key} data-testid="photo-month" className="pt-4">
                <h3 className="mb-2 px-3">
                  <span className="relative inline-block pb-1 text-headline text-foreground">
                    {monthTitle(group.key, zh)}
                    <DoodleUnderline variant={Number(group.key.slice(5)) || 0} animate={false} />
                  </span>
                </h3>
                <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-6">
                  {group.items.map(photo => (
                    <button
                      key={photo.url}
                      type="button"
                      onClick={() => setLightboxPhotos([photo.url])}
                      title={`${shortDate(photo.date, lang)}${photo.momentText ? ' · ' + photo.momentText : ''}`}
                      className="aspect-square overflow-hidden rounded-lg bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <StorageImage src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  // Written on the page: a handwritten heading with its link beside it, no rule or sprig between sections.
  return (
    <section className="min-w-0 px-1">
      <div className="mb-2 flex items-baseline gap-3">
        <h2 className="font-handwriting text-title3 text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
