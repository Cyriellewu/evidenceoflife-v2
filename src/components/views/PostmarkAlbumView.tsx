import { useMemo } from 'react';
import { DoodleStamp } from '@/components/DoodleIcons';
import { SheetEmptyState, SheetHeader } from '@/components/sheet/SheetShell';
import { KeepsakePostmark, type KeepsakePostmarkInfo } from '@/components/views/today/RecapScrapbook';
import { keepsakePostmarkFor } from '@/components/views/today/keepsakePostmark';
import { useDateLocale } from '@/hooks/useDateLocale';
import { useLanguage } from '@/hooks/useLanguage';
import { isKeepsakeMoment } from '@/lib/momentTags';
import type { Moment } from '@/types';

type Entry = { id: string; day: string; mark: KeepsakePostmarkInfo };

/**
 * The postmark album: one stamp (place and date) for every keepsake you have cut
 * out, newest first. Built only from the moments the app already holds: no photo
 * is shown or fetched here, and nothing new is queried. Tapping a stamp opens
 * that day on Today.
 */
export function PostmarkAlbumView({ moments, onOpenDate }: { moments: Moment[]; onOpenDate: (day: string) => void }) {
  const { lang, t } = useLanguage();
  const { formatDate } = useDateLocale();
  const entries = useMemo<Entry[]>(
    () =>
      moments
        .filter((m) => isKeepsakeMoment(m.tags))
        .sort((a, b) => (a.date === b.date ? (b.createdAt ?? '').localeCompare(a.createdAt ?? '') : b.date.localeCompare(a.date)))
        .flatMap((m) => {
          const mark = keepsakePostmarkFor(m, lang, formatDate);
          return mark ? [{ id: m.id, day: m.date.slice(0, 10), mark }] : [];
        }),
    [moments, lang, formatDate],
  );

  return (
    <div className="flex h-full flex-col bg-background" data-testid="postmark-album">
      <SheetHeader
        title={t('postmarks.title')}
        subtitle={entries.length > 0 ? t('postmarks.count').replace('{n}', String(entries.length)) : undefined}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-3">
        {entries.length === 0 ? (
          <SheetEmptyState
            icon={<DoodleStamp size={28} />}
            title={t('postmarks.emptyTitle')}
            hint={t('postmarks.emptyHint')}
          />
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-3 gap-y-5">
            {entries.map(({ id, day, mark }) => (
              <li key={id} className="flex justify-center">
                <button
                  type="button"
                  data-testid="postmark-item"
                  onClick={() => onOpenDate(day)}
                  aria-label={`${mark.place ? `${mark.place}, ` : ''}${mark.date}`}
                  className="relative h-[84px] w-[84px] rounded-full transition-transform active:scale-95"
                >
                  <KeepsakePostmark {...mark} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
