import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface MobileNavChromeProps {
  /** Optional center control (e.g. the Deadlines | Habits switch, a page title). */
  centerSlot?: ReactNode;
  /** Drop the visible top bar (Day and Profile have their own headers). */
  hideBar?: boolean;
}

/**
 * Phone top bar for pages that need one (Notes, Upcoming, Map, a sub-page).
 * It carries a back slot and a title slot only: navigation lives in the bottom
 * row (PhoneTabBar). The ☰ drawer and its left-edge swipe are gone.
 */
/** Tailwind variant: both slots are empty. */
const EMPTY = '[&:has(#mobile-nav-center:empty):has(#mobile-nav-leading:empty)]';

export function MobileNavChrome({ centerSlot, hideBar = false }: MobileNavChromeProps) {
  if (hideBar) return <div aria-hidden className="h-[env(safe-area-inset-top)] md:hidden" />;
  return (
    <div
      data-testid="mobile-top-bar"
      className={cn(
        // Opaque: a translucent bar let scrolled text ghost through it.
        'sticky top-0 -mx-2 mb-1 border-b border-border/35 bg-background px-2 md:hidden sm:-mx-3 sm:px-3',
      // Nothing to carry (no title, no back button): fold to the safe-area inset. The
      // grid keeps a layout box (height 0, not display:none) so MapView can still find its slots.
      EMPTY + ':mb-0', EMPTY + ':border-b-0',
        'pt-[env(safe-area-inset-top)]',
        'z-[130]',
      )}
    >
      <div className={cn('grid h-10 grid-cols-[2.25rem_1fr_2.25rem] items-center', EMPTY + ':h-0 ' + EMPTY + ':overflow-hidden')}>
        {/* A sub-page (e.g. a Map city) may portal a back button into #mobile-nav-leading. */}
        <div className="relative h-8 w-8">
          <div id="mobile-nav-leading" className="absolute inset-y-0 left-0 flex w-max items-center empty:pointer-events-none" />
        </div>
        {/* Pages without a centerSlot (e.g. Map) may portal a compact title here. */}
        <div id="mobile-nav-center" className="flex min-w-0 items-center justify-center">
          {centerSlot}
        </div>
        <div aria-hidden className="h-8 w-8" />
      </div>
    </div>
);
}
