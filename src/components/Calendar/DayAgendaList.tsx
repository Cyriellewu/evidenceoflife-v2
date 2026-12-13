import { ChevronRight } from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { DoodleNode, DoodleWavyLine } from '@/components/DoodleCircle';

export interface DayAgendaItem {
  id: string;
  label: string;
  color: string;
  type: 'moment' | 'todo' | 'imported';
  timeLabel?: string;
  photos?: string[];
  detail?: string;
}

interface DayAgendaListProps {
  items: DayAgendaItem[];
  /** Seed for the line's wobble; the day of the month, like the Recap timeline. */
  variant: number;
  zh: boolean;
  onSelect: () => void;
}

/**
 * One day's items in the Recap timeline's doodle style: a hand-drawn wavy line
 * down the left, a doodle node per item, the time beside it, then what happened.
 * Items arrive already in time order.
 */
export function DayAgendaList({ items, variant, zh, onSelect }: DayAgendaListProps) {
  const kind = (t: DayAgendaItem['type']) =>
    t === 'todo' ? (zh ? '任务' : 'Task') : t === 'imported' ? (zh ? '日程' : 'Event') : (zh ? '瞬间' : 'Moment');
  return (
    <ol data-testid="month-day-agenda" className="relative pb-4">
      <DoodleWavyLine
        key={variant}
        waves={Math.max(2, items.length)}
        variant={variant}
        className="bottom-5 left-[3.625rem] top-5"
      />
      {items.map((ev, i) => (
        <li key={`${ev.type}-${ev.id}`} data-testid="month-day-agenda-item">
          <button type="button" onClick={onSelect} className="flex w-full items-start gap-2 py-2.5 text-left active:opacity-60">
            <span className="w-10 shrink-0 pt-0.5 text-right text-footnote tabular-nums text-muted-foreground">{ev.timeLabel ?? ''}</span>
            <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center">
              <DoodleNode color={ev.color} variant={i} className="h-3 w-3" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-subhead font-medium leading-snug text-foreground">{ev.label}</span>
              {ev.detail && (
                <span className="mt-0.5 line-clamp-2 block text-footnote leading-snug text-muted-foreground">{ev.detail}</span>
              )}
              <span className="mt-0.5 block text-footnote text-muted-foreground/65">{kind(ev.type)}</span>
              {ev.photos && ev.photos.length > 0 && (
                <span className="mt-2 flex gap-1.5">
                  {ev.photos.slice(0, 4).map((photo, pi) => (
                    <span key={`${photo}-${pi}`} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-secondary/50">
                      <StorageImage src={photo} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      {pi === 3 && ev.photos!.length > 4 && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-footnote font-medium text-white">
                          +{ev.photos!.length - 4}
                        </span>
                      )}
                    </span>
                  ))}
                </span>
              )}
            </span>
            <ChevronRight size={14} className="mt-1 shrink-0 text-muted-foreground/45" />
          </button>
        </li>
      ))}
    </ol>
  );
}
