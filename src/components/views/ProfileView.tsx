import { ReactNode, useMemo, useState } from 'react';
import { LifeHeatmap } from '@/components/today/LifeHeatmap';
import { LifeCalendar } from '@/components/views/LifeCalendar';
import monetPainting from '@/assets/monet-impression-sunrise.jpg';
import { getDailyArtwork } from '@/lib/dailyArtwork';
import { RefreshCw, X } from 'lucide-react';
import { DoodleChevron, DoodleSettings } from '@/components/DoodleIcons';
import { WashiTape, printTiltFor, profileTodayNote } from '@/components/profile/journalBits';
import { isKeepsakeMoment } from '@/lib/momentTags';
import { DoodleUnderline } from '@/components/DoodleCircle';
import { DoodleEmoji } from '@/components/DoodleEmoji';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { useProfile } from '@/hooks/useProfile';
import { useDues } from '@/hooks/useDues';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { anchoredToday, anchoredTodayStr } from '@/lib/demoAnchor';
import { buildLocalLifeReplay, pickReplayLang, replayStoryMatchesLang, sortReplayEvents } from '@/components/views/today/todayHelpers';
import { format } from 'date-fns';
import { DayRecord, Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { StorageImage } from "@/components/StorageImage";
import { SettingsPanel } from '@/components/profile/SettingsPanel';
import { useBackToClose } from '@/hooks/useBackToClose';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { buildRecentDigest, localDay } from '@/lib/recentDigest';
import { formatShortDate, formatShortDateKey } from '@/lib/timeFormat';

interface ProfileViewProps {
  stats: {
    daysRecorded: number;
    momentsCaptured: number;
    placesVisited: number;
    tasksDone: number;
  };
  moments: Moment[];
  dayRecords: Map<string, DayRecord>;
  getMomentsForDate: (date: string) => Moment[];
  todos?: Todo[];
  importedEvents?: ImportedEvent[];
  /** Opens the keepsakes (postmark) collection page. */
  onOpenCollection?: () => void;
}

function formatDuration(totalSeconds: number, lang: string) {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return lang === 'zh' ? `${m}分钟` : `${m}m`;
  if (m <= 0) return lang === 'zh' ? `${h}小时` : `${h}h`;
  return lang === 'zh' ? `${h}小时${m}分钟` : `${h}h ${m}m`;
}

function shortDate(value: string, lang: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return formatShortDate(parsed, lang);
}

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

function dayTitle(key: string, zh: boolean): string {
  return formatShortDateKey(key, zh ? 'zh' : 'en');
}

export function ProfileView({ stats, moments, dayRecords, getMomentsForDate, todos = [], importedEvents = [], onOpenCollection }: ProfileViewProps) {
  const { profile } = useProfile();
  const { isDemo } = useAuth();
  const { dues } = useDues();
  const { lang, t } = useLanguage();
  const zh = lang === 'zh';
  const dailyArtwork = useMemo(() => getDailyArtwork(new Date()), []);

  const [page, setPage] = useState<'profile' | 'settings' | 'calendar'>('profile');
  const [lightboxPhotos, setLightboxPhotos] = useState<string[] | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [albumOpen, setAlbumOpen] = useState(false);
  // Settings, the life calendar and the photo album are pages over Me: Back
  // (browser, phone swipe, the back word) returns to Me, one level.
  useBackToClose({ field: 'eolProfilePage', openKey: page === 'profile' ? null : page, close: () => setPage('profile') });
  useBackToClose({ field: 'eolProfileAlbum', openKey: albumOpen ? 'album' : null, close: () => setAlbumOpen(false) });
  const [lifeReplay, setLifeReplay] = useState<string | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);

  // Life Replay is about "today": in the public demo that is its pinned data day.
  const todayStr = anchoredTodayStr(isDemo);
  const todayMoments = useMemo(() => moments.filter(m => m.date === todayStr), [moments, todayStr]);
  const todayTodos = useMemo(() => todos.filter(todo => todo.date === todayStr), [todos, todayStr]);
  const todayImportedEvents = useMemo(
    () => importedEvents.filter(event => {
      const parsed = new Date(event.start_time);
      return Number.isFinite(parsed.getTime()) && format(parsed, 'yyyy-MM-dd') === todayStr;
    }),
    [importedEvents, todayStr],
  );
  const evidenceStats = useMemo(() => {
    const recordedDays = new Set<string>();
    moments.forEach(moment => recordedDays.add(moment.date));
    todos.forEach(todo => {
      if (!todo.date.startsWith('_due_')) recordedDays.add(todo.date);
    });
    importedEvents.forEach(event => {
      const parsed = new Date(event.start_time);
      if (Number.isFinite(parsed.getTime())) recordedDays.add(format(parsed, 'yyyy-MM-dd'));
    });
    return {
      daysRecorded: Math.max(stats.daysRecorded, recordedDays.size),
      proofToday: todayMoments.length + todayTodos.filter(todo => todo.is_completed || (todo.timer_seconds || 0) > 0).length + todayImportedEvents.length,
    };
  }, [importedEvents, moments, stats.daysRecorded, todayImportedEvents.length, todayMoments.length, todayTodos, todos]);

  // The demo is frozen on its pinned day: Recent and the heatmap end there and
  // never show the fixture's later days.
  const digest = useMemo(
    () => buildRecentDigest(moments, anchoredToday(isDemo), 3, { hideFuture: isDemo }),
    [moments, isDemo],
  );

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

  // A keepsake's cut-out is sticker art: Profile shows real photos only.
  const keepsakePhotos = useMemo(
    () => new Set(moments.filter(m => isKeepsakeMoment(m.tags)).flatMap(m => m.photos ?? [])),
    [moments],
  );

  const photosByMonth = useMemo(() => groupInOrder(recentPhotos, p => localDay(p.date).slice(0, 7)), [recentPhotos]);

  const upcomingDues = useMemo(() => {
    return dues
      .filter(due => !due.is_completed && due.due_date)
      .sort((a, b) => new Date(a.due_date!).getTime() - new Date(b.due_date!).getTime())
      .slice(0, 3);
  }, [dues]);

  const randomMemory = useMemo(() => {
    const pastMoments = moments.filter(m => m.date !== todayStr && (m.text || m.emoji));
    if (pastMoments.length === 0) return null;
    return pastMoments[Math.floor(Math.random() * pastMoments.length)];
  }, [moments, todayStr]);

  const generateLifeReplay = async () => {
    setReplayLoading(true);
    const events = sortReplayEvents(todayMoments.map(m => ({
      time: m.createdAt ? format(new Date(m.createdAt), 'HH:mm') : '',
      title: m.tags?.[0] || m.text || m.emoji || '',
      duration: m.timer_seconds ? `${Math.round(m.timer_seconds / 60)}m` : '',
    })).filter(e => e.title));

    if (events.length < 3) {
      setLifeReplay(zh ? '今天的记录还不够，至少要 3 条。' : 'Need at least 3 activities for a replay.');
      setReplayLoading(false);
      return;
    }

    try {
      const { data } = await supabase.functions.invoke('life-replay', { body: { events, lang: pickReplayLang([], lang) } });
      const replayLang = pickReplayLang([], lang);
      setLifeReplay((data?.story && replayStoryMatchesLang(data.story, replayLang) ? data.story : null) || buildLocalLifeReplay(events, lang) || (zh ? '今天还没有足够的活动来生成回放。' : 'Not enough activity today for a replay.'));
    } catch {
      const fallback = buildLocalLifeReplay(events, lang);
      if (fallback) setLifeReplay(fallback);
      else toast.error(zh ? '回放生成失败' : 'Replay failed');
    }
    setReplayLoading(false);
  };

  if (page === 'calendar') {
    return (
      <LifeCalendar
        allMoments={moments}
        dayRecords={dayRecords}
        getMomentsForDate={getMomentsForDate}
        onClose={() => setPage('profile')}
      />
    );
  }

  if (page === 'settings') {
    return <SettingsPanel moments={moments} onBack={() => setPage('profile')} />;
  }

  const displayTitle = profile?.display_name || (zh ? '我' : 'Me');
  const coverSrc = profile?.homepage_image_url || dailyArtwork.imageUrl;
  const todayNote = profileTodayNote({ days: evidenceStats.daysRecorded }, lang);
  const sectionLink = 'inline-flex min-h-[44px] items-center gap-0.5 font-handwriting text-subhead text-muted-foreground transition-colors hover:text-foreground';

  return (
    <div className="flex-1 w-full overflow-y-auto px-4 pb-14 pt-4 sm:px-5 lg:px-7">
      <div className="mx-auto max-w-[760px] space-y-8">
        {/* Who + today. The cover is a print taped onto the page; editing lives in Settings only. */}
        <section data-testid="profile-hero">
          <div className="px-2 pt-2">
            <div data-testid="profile-cover-print" className="recap-card relative p-1.5" style={{ transform: 'rotate(-0.8deg)' }}>
              <WashiTape className="-top-2 left-6" rotate={-4} />
              <div className="relative h-36 overflow-hidden rounded-[2px] sm:h-44">
                <StorageImage
                  src={coverSrc}
                  alt={profile?.homepage_image_url ? '' : `${dailyArtwork.title} by ${dailyArtwork.artist}`}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={(event) => { event.currentTarget.src = monetPainting; }}
                />
              </div>
            </div>
          </div>
          <div className="px-1">
            <div className="relative -mt-9 flex items-end gap-3 pl-5">
              <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-full border-[3px] border-background bg-secondary">
                {profile?.avatar_url ? (
                  <StorageImage src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-title1">🌱</span>
                )}
              </div>
            </div>
            <h1 className="mt-3 break-words pl-1 font-serif text-title2 text-foreground">{displayTitle}</h1>
            {todayNote && (
              <p data-testid="profile-summary" className="mt-1 pl-1 font-handwriting text-subhead text-muted-foreground">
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

        {/* The keepsakes page stays one tap away; no sticker or postmark previews on Profile. */}
        {onOpenCollection && (
          <h2 className="px-1">
            <button type="button" data-testid="profile-collection" onClick={onOpenCollection} className="inline-flex min-h-[44px] items-center gap-1 font-handwriting text-title3 text-foreground transition-colors hover:text-primary">
              {t('collection.title')} <DoodleChevron size={16} className="text-muted-foreground" />
            </button>
          </h2>
        )}

        <Section
          title={zh ? '活跃日历' : 'Activity'}
          action={
            <button type="button" onClick={() => setPage('calendar')} className={sectionLink}>
              {zh ? '全年' : 'Year'} <DoodleChevron size={14} />
            </button>
          }
        >
          <LifeHeatmap allMoments={moments} showHeader={false} today={isDemo ? anchoredToday(true) : undefined} />
        </Section>

        {upcomingDues.length > 0 && (
          <Section title={zh ? '快到期' : 'Coming up'}>
            <ul data-testid="profile-coming-up" className="space-y-2.5">
              {upcomingDues.map(due => (
                <li key={due.id} className="flex items-baseline gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-subhead text-foreground">{due.title}</p>
                    {due.steps?.length > 0 && (
                      <p className="text-footnote text-muted-foreground">
                        {due.steps.filter(s => s.is_completed).length}/{due.steps.length} {zh ? '步' : 'steps'}
                      </p>
                    )}
                  </div>
                  <span className="flex-shrink-0 font-handwriting text-footnote tabular-nums text-muted-foreground">
                    {due.due_date ? shortDate(due.due_date, lang) : ''}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={zh ? '最近记录' : 'Recent'}>
          {digest.days.length > 0 ? (
            <>
              {digest.week.moments > 0 && (
              <p data-testid="recent-week" className="mb-3 text-footnote text-muted-foreground">
                {zh
                  ? `本周：${digest.week.days} 天，${digest.week.moments} 条记录${digest.week.focusSeconds > 0 ? `，${formatDuration(digest.week.focusSeconds, lang)}` : ''}`
                  : `This week: ${digest.week.days} ${digest.week.days === 1 ? 'day' : 'days'}, ${digest.week.moments} ${digest.week.moments === 1 ? 'moment' : 'moments'}${digest.week.focusSeconds > 0 ? `, ${formatDuration(digest.week.focusSeconds, lang)}` : ''}`}
              </p>
              )}
              {/* Each day is written straight on the page: the date in hand, its headline, a print or two. */}
              <ol data-testid="recent-timeline" className="space-y-5">
                {digest.days.map(day => {
                  const open = openDay === day.key;
                  const photos = day.photos.filter(url => !keepsakePhotos.has(url));
                  const meta = [
                    day.moreCount > 0 ? (zh ? `另外 ${day.moreCount} 条` : `+${day.moreCount} more`) : null,
                    photos.length > 0 ? (zh ? `${photos.length} 张照片` : `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`) : null,
                    day.focusSeconds > 0 ? formatDuration(day.focusSeconds, lang) : null,
                    photos.length === 0 && day.focusSeconds <= 0 ? day.topTag : null,
                  ].filter(Boolean).join(', ');
                  return (
                    <li key={day.key} data-testid="recent-day" className="list-none">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => setOpenDay(open ? null : day.key)}
                          aria-expanded={open}
                          data-testid="recent-day-toggle"
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="font-handwriting text-footnote tabular-nums text-muted-foreground">{dayTitle(day.key, zh)}</p>
                          <p className="mt-0.5 break-words text-subhead text-foreground">
                            {momentTitle(day.headline.text) || (zh ? '一条记录' : 'A moment')}
                          </p>
                          {meta && <p className="mt-0.5 text-footnote text-muted-foreground">{meta}</p>}
                        </button>
                        {photos.length > 0 && (
                          <div className="flex flex-shrink-0 pt-1">
                            {photos.slice(0, 2).map((url, i) => (
                              <button
                                key={url}
                                type="button"
                                onClick={() => setLightboxPhotos(photos)}
                                aria-label={zh ? '查看照片' : 'View photos'}
                                className={cn('recap-card relative p-0.5 pb-1.5', i > 0 && '-ml-2')}
                                style={{ transform: `rotate(${printTiltFor(url)}deg)` }}
                              >
                                <StorageImage src={url} alt="" loading="lazy" className="h-11 w-11 rounded-[1px] bg-secondary/40 object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {open && (
                        <ul data-testid="recent-day-entries" className="mt-2 space-y-1.5">
                          {day.entries.map(entry => (
                            <li key={entry.id} className="flex items-start gap-1.5 text-subhead leading-snug text-foreground/85">
                              {entry.emoji && <DoodleEmoji emoji={entry.emoji} className="mt-0.5 flex-shrink-0" />}
                              <span className="min-w-0 break-words">{momentTitle(entry.text) || (zh ? '一条记录' : 'A moment')}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p data-testid="recent-empty" className="py-4 font-handwriting text-title3 text-muted-foreground">
              {zh ? '记下第一条 moment，这里就会有内容。' : 'Log a moment and it shows up here.'}
            </p>
          )}
        </Section>

        <Section
          title={zh ? '回顾' : 'Look back'}
          action={
            <button type="button" onClick={generateLifeReplay} disabled={replayLoading} className={cn(sectionLink, 'gap-1 disabled:opacity-50')}>
              <RefreshCw size={13} className={replayLoading ? 'motion-safe:animate-spin' : ''} />
              {zh ? '讲讲今天' : 'Replay today'}
            </button>
          }
        >
          {lifeReplay || replayLoading ? (
            <p className="text-subhead leading-7 text-foreground/85">
              {replayLoading ? (zh ? '正在整理…' : 'Putting it together…') : lifeReplay}
            </p>
          ) : randomMemory ? (
            <div>
              <p className="text-footnote tabular-nums text-muted-foreground">{t('profile.memory')} · {formatShortDateKey(randomMemory.date, lang)}</p>
              <p className="mt-1 text-subhead leading-relaxed text-foreground/85">
                {randomMemory.emoji && <span className="mr-1.5">{randomMemory.emoji}</span>}
                {momentTitle(randomMemory.text)}
              </p>
            </div>
          ) : (
            <p className="text-subhead text-muted-foreground">
              {zh ? '把今天的记录连成一小段话。' : 'Turn today\'s moments into a short paragraph.'}
            </p>
          )}
        </Section>

        {/* pm-17: Settings is the page's last line, in plain sight (not a gear on the cover photo). */}
        <button
          type="button"
          data-testid="profile-settings-row"
          onClick={() => setPage('settings')}
          className="flex min-h-[44px] w-full items-center gap-2.5 px-1 text-left font-handwriting text-title3 text-foreground/85 transition-colors hover:text-foreground"
        >
          <DoodleSettings size={20} strokeWidth={1.8} className="shrink-0" />
          <span className="flex-1">{zh ? '设置' : 'Settings'}</span>
          <DoodleChevron size={16} className="text-muted-foreground" />
        </button>
      </div>

      {lightboxPhotos && (
        <PhotoLightbox photos={lightboxPhotos} onClose={() => setLightboxPhotos(null)} closeLabel={zh ? '关闭' : 'Close'} />
      )}

      {albumOpen && (
        <div className="fixed inset-0 z-[250] flex flex-col bg-background pt-[env(safe-area-inset-top)] animate-fade-in">
          <div className="flex items-center justify-between border-b border-border/45 px-4 py-3">
            <h2 className="text-[17px] font-semibold text-foreground">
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
