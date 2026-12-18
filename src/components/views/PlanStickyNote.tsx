// Notes, as one small sticky note stuck on Day under the task list, so Notes
// needs no nav row of its own. It shows the note at the top of the user's
// Notes; tapping it opens the Notes page on that note's tab (where adding,
// editing, moving and deleting live). Empty, it is one quiet "write a note".
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { useTopStickyNote } from '@/hooks/useTopStickyNote';

/** Lines shown before "+N more"; the sticky stays small instead of cutting text. */
const SHOWN_LINES = 3;

/** A hand-drawn "›": one uneven stroke, not a font glyph (same as the due strip's). */
function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 8 12" width={7} height={11} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.6 1.4 C3.4 3.4 5.4 5 6.4 6.1 C5.2 7.5 3.2 9.4 1.8 10.7" />
    </svg>
  );
}

export function PlanStickyNote({ onOpen, className }: { onOpen: (category?: string) => void; className?: string }) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const { note, ready } = useTopStickyNote();
  if (!ready) return null;

  const shown = note ? note.items.slice(0, SHOWN_LINES) : [];
  const more = note ? note.items.length - shown.length : 0;
  const label = zh ? '笔记' : 'Notes';

  return (
    <button
      type="button"
      data-testid="day-sticky-note"
      aria-label={note ? `${label}: ${note.title}` : label}
      onClick={() => onOpen(note?.category)}
      className={cn(
        'note-tone note-cream relative block -rotate-2 rounded-sm bg-[color:var(--note-surface)] px-4 pb-3 pt-4 text-left font-handwriting text-[color:var(--note-ink)] shadow-sm transition-transform motion-reduce:rotate-0 motion-reduce:transition-none hover:-rotate-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // A note gets a small sheet; the empty slip is only as wide as its words.
        note ? 'w-[min(14rem,70%)]' : 'w-auto pr-6',
        className,
      )}
    >
      <span
        aria-hidden
        data-testid="day-sticky-tape"
        className="pointer-events-none absolute -top-2 left-1/2 h-4 w-11 -translate-x-1/2 rotate-3 rounded-[2px] bg-primary/30 dark:bg-primary/40"
      />
      {note ? (
        <>
          <span className="block break-words text-subhead leading-snug">{note.title}</span>
          {shown.length > 0 && (
            <span className="mt-1 block space-y-0.5">
              {shown.map((item) => (
                <span key={item.id} className="flex items-baseline gap-2 text-footnote leading-snug">
                  <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 -translate-y-0.5 rounded-full border border-current opacity-60', item.done && 'bg-current')} />
                  <span className={cn('min-w-0 break-words', item.done && 'opacity-50')}>{item.text}</span>
                </span>
              ))}
            </span>
          )}
          {more > 0 && <span className="mt-0.5 block pl-3.5 text-footnote opacity-60">{zh ? `还有 ${more} 条` : `+${more} more`}</span>}
          <span className="mt-2 flex items-center justify-end gap-1 text-footnote opacity-70">
            <span>{zh ? '全部笔记' : 'all notes'}</span>
            <Chevron />
          </span>
        </>
      ) : (
        <span className="block text-subhead leading-snug opacity-70">{zh ? '写条笔记' : 'write a note'}</span>
      )}
    </button>
  );
}
