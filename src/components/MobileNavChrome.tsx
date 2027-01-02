import { NavLabel } from '@/components/NavLabel';
import { DOCK_REMEASURE_EVENT } from '@/lib/dockMeasure';
import { startTransition, useEffect, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { NavDoodleIcon } from '@/components/DoodleIcons';
import { TabType } from '@/types';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import { BrandLogo } from '@/components/BrandLogo';
import { StorageImage } from '@/components/StorageImage';
import { NAV_TINT, phoneNavItems, type PhoneNavItem } from '@/components/navConfig';
import { AXIS_LOCK_PX, lockAxis, openProgress, shouldClose } from '@/lib/navSwipe';
import { swipeHaptic } from '@/lib/haptics';
import { hasBackLayer, lastPopstateAt } from '@/hooks/useBackToClose';
import { cn } from '@/lib/utils';

/** Drawer width as a share of the viewport; keep in sync with --nav-w in index.css. */
const NAV_WIDTH_RATIO = 0.8;
/** The pushed card takes this long to settle; html[data-nav-active] outlives it. */
const NAV_SETTLE_MS = 380;
/** How long an edge swipe waits for the browser's own Back before going back itself. */
export const EDGE_BACK_WAIT_MS = 350;

interface MobileNavChromeProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The lit line: Index maps an open sheet to its place (tabForSheet). */
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  /** Optional center control (e.g. Tasks | Timeline), like Chat | Work in the reference. */
  centerSlot?: ReactNode;
  /** Drop the visible top bar (Today puts its switcher at the bottom instead). */
  hideBar?: boolean;
}

/**
 * Phone chrome with a push-style drawer: the app shell (.nav-shell in Index)
 * slides right and scales into a rounded card while the nav sits underneath.
 * - Swipe right from the left edge opens it (the only visible way in: the owner
 *   rejected a ☰, a three-stroke doodle and the logo as the opener)
 * - Swipe left on the nav or the pushed card follows the finger and closes it
 * - Tapping the visible sliver of the card closes it (Radix outside-press)
 */
export function MobileNavChrome({
  open,
  onOpenChange,
  activeTab,
  onTabChange,
  centerSlot,
  hideBar = false,
}: MobileNavChromeProps) {
  const { lang, t } = useLanguage();
  const { profile } = useProfile();
  const { places, me } = phoneNavItems(t, lang);

  // Swipe right from the left edge (phones only; the chrome is md:hidden) means
  // Back: with a sub-page, card or dialog open it goes back ONE level, like the
  // browser's Back and the in-app back word. Only with nothing to go back to does
  // it open the drawer, and never both (owner: swiping back on a New York card or
  // the stamp album pulled the drawer out, then jumped a page).
  useEffect(() => {
    if (open) return;
    let startX = 0;
    let startY = 0;
    let startAt = 0;
    let tracking = false;
    let committed = false;
    let goBack = false;
    // Decided when the finger lands: Safari may already pop the layer mid-swipe.
    let layerOpen = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      committed = false;
      goBack = false;
      tracking = e.touches.length === 1 && t.clientX <= 24 && window.innerWidth < 768;
      startX = t.clientX;
      startY = t.clientY;
      startAt = performance.now();
      layerOpen = tracking && hasBackLayer();
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      if (dy > 40) { tracking = false; return; }
      if (dx > 56 && dx > dy * 1.5) {
        tracking = false;
        committed = true;
        if (layerOpen) { goBack = true; return; }
        onOpenChange(true);
      }
    };
    // touchmove is not a user activation on iOS, so the tick waits for release.
    const onEnd = () => {
      tracking = false;
      if (committed) { committed = false; swipeHaptic(); }
      if (!goBack) return;
      goBack = false;
      const swipedAt = startAt;
      // Safari (in the browser, not the home-screen app) runs the same swipe as
      // its own Back. Go back ourselves only when it did not, so one swipe is
      // always exactly one level.
      window.setTimeout(() => {
        if (lastPopstateAt() < swipedAt && hasBackLayer()) window.history.back();
      }, EDGE_BACK_WAIT_MS);
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
    };
  }, [open, onOpenChange]);

  // html[data-nav-active] paints the warm backdrop; it outlives the close
  // animation so the card never reveals the plain page behind it.
  useEffect(() => {
    const root = document.documentElement;
    if (open) {
      root.removeAttribute('data-nav-dragging');
      root.style.removeProperty('--nav-p');
      root.setAttribute('data-nav-active', '');
      root.style.touchAction = 'pan-y';
      return;
    }
    root.style.removeProperty('touch-action');
    const timer = window.setTimeout(() => {
      root.removeAttribute('data-nav-active');
      root.style.removeProperty('--nav-p');
      // Fixed docks skipped measuring while the shell was transformed.
      window.dispatchEvent(new Event(DOCK_REMEASURE_EVENT));
    }, NAV_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Swipe left anywhere (nav column or pushed card) closes the drawer. The axis
  // locks after AXIS_LOCK_PX so vertical scrolling in the nav is untouched.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const travel = () => window.innerWidth * NAV_WIDTH_RATIO;
    let tracking = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let progress = 1;
    const onStart = (e: TouchEvent) => {
      tracking = e.touches.length === 1 && window.innerWidth < 768;
      dragging = false;
      const t = e.touches[0];
      startX = lastX = t.clientX;
      startY = t.clientY;
      lastT = e.timeStamp;
      velocity = 0;
      progress = 1;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      if (!dragging) {
        const axis = lockAxis(dx, t.clientY - startY);
        if (axis === null) return;
        if (axis === 'y' || dx > 0) { tracking = false; return; }
        dragging = true;
        root.setAttribute('data-nav-dragging', '');
      }
      const dt = Math.max(1, e.timeStamp - lastT);
      velocity = 0.6 * velocity + 0.4 * ((t.clientX - lastX) / dt);
      lastX = t.clientX;
      lastT = e.timeStamp;
      progress = openProgress(dx + AXIS_LOCK_PX, travel());
      root.style.setProperty('--nav-p', String(progress));
    };
    const onEnd = () => {
      const wasDragging = dragging;
      tracking = false;
      dragging = false;
      if (!wasDragging) return;
      root.removeAttribute('data-nav-dragging');
      if (shouldClose(progress, velocity)) {
        root.style.setProperty('--nav-p', '0');
        swipeHaptic();
        onOpenChange(false);
      } else {
        root.style.setProperty('--nav-p', '1');
      }
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [open, onOpenChange]);

  // No visible opener: the left-edge swipe opens the drawer (owner, 2026-12-17:
  // no ☰, no doodle, no logo). Keyboard and screen-reader users keep a real
  // button; it stays visually hidden until it takes keyboard focus.
  const menuButton = (
    <button
      type="button"
      onClick={() => onOpenChange(true)}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="mobile-menu-button"
      className="sr-only focus-visible:not-sr-only focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:whitespace-nowrap focus-visible:rounded-lg focus-visible:bg-background focus-visible:px-3 focus-visible:text-subhead focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {lang === 'zh' ? '打开菜单' : 'Open menu'}
    </button>
  );

  // Close first, switch the page once the card's slide has started. Closing and
  // mounting the new page in one task (the whole shell re-renders on close)
  // held the card still for ~400ms, then it snapped shut (smoothness audit #2).
  // The card's slide starts in this frame from the shell's attribute (React
  // writes the same value when it catches up); the state change and the new
  // page follow two frames later, the page inside a transition.
  const go = (tab: TabType) => {
    document.querySelector('.nav-shell')?.setAttribute('data-nav-open', 'false');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      onOpenChange(false);
      startTransition(() => onTabChange(tab));
    }));
  };

  return (
    <>
      {hideBar ? (
        // Day and Profile have no bar: only the safe-area inset, and the
        // keyboard-only opener in the top-right corner, off the Day artwork.
        // A fixed, opaque band the height of the status bar sits over the page, so
        // a scrolled Day (artwork, week strip) never slides under the clock.
        // Fixed, not sticky: it must not change how the page scrolls.
        <>
          <div
            data-testid="safe-area-top-scrim"
            aria-hidden
            className="pointer-events-none fixed inset-x-0 top-0 z-[125] h-[env(safe-area-inset-top)] bg-background md:hidden"
          />
          <div className="relative h-[env(safe-area-inset-top)] md:hidden">
            <div className="absolute right-0 top-[env(safe-area-inset-top)] z-[30] pt-0.5">{menuButton}</div>
          </div>
        </>
      ) : (
      <div
        data-testid="mobile-top-bar"
        className={cn(
          // Opaque: a translucent bar let scrolled text ghost through it.
          'sticky top-0 -mx-2 mb-1 border-b border-border/35 bg-background px-2 md:hidden sm:-mx-3 sm:px-3',
          'pt-[env(safe-area-inset-top)]',
          open ? 'z-[40]' : 'z-[130]',
        )}
      >
        <div className="grid h-10 grid-cols-[2.25rem_1fr_2.25rem] items-center">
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
        <span className="absolute right-2 top-[calc(env(safe-area-inset-top)+0.125rem)] sm:right-3">{menuButton}</span>
      </div>
      )}

      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // Focus the drawer itself, not the first line: a programmatic focus on the
            // lit line drew the focus ring on every open (pm audit #20). Tab still
            // walks the lines, and the ring shows for keyboard focus only.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
            }}
            className="nav-drawer-content nav-paper fixed inset-y-0 left-0 z-[220] flex w-[80vw] flex-col outline-none"
          >
            <DialogPrimitive.Title className="sr-only">
              {lang === 'zh' ? '导航' : 'Navigation'}
            </DialogPrimitive.Title>
            <div className="flex items-center gap-3.5 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <BrandLogo variant="mark" alt="" className="h-10 w-10 flex-shrink-0" />
              {/* Never cut: no zh brand name exists, so the English name stays and may wrap
                  (e.g. while the brand face is still loading) instead of ending in "…". */}
              <span data-testid="drawer-wordmark" className="font-brand min-w-0 break-words text-display font-normal leading-none tracking-normal text-foreground">
                Evidence of life
              </span>
            </div>
            {/* A plain thin rule under the logo row (owner: the hand-drawn wavy rule was ugly). */}
            <div data-testid="drawer-header-divider" className="mx-4 border-t border-border/35" />
            <nav
              aria-label={lang === 'zh' ? '导航' : 'Navigation'}
              className="min-h-0 flex-1 touch-pan-y overflow-y-auto px-3 pb-3 pt-4"
            >
              <ul className="space-y-1">
                {places.map((item) => (
                  <li key={item.id}>
                    <DrawerLine item={item} active={activeTab === item.id} onClick={() => go(item.id)} />
                  </li>
                ))}
              </ul>
            </nav>
            {/* Profile is the last line, in a footer below the list so it never overlaps the places. */}
            <div
              data-testid="drawer-footer"
              className="shrink-0 border-t border-border/35 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
            >
              <DrawerLine
                item={me}
                active={activeTab === 'profile'}
                onClick={() => go('profile')}
                leading={profile?.avatar_url ? (
                  <StorageImage src={profile.avatar_url} alt="" className="h-6 w-6 flex-shrink-0 rounded-full object-cover" />
                ) : undefined}
              />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}

/**
 * One drawer line: the doodle icon in its own colour and a handwritten word. The lit one has a
 * soft rounded fill (owner pick, 2026-12-24).
 * No underline (owner: the wavy underline was ugly).
 */
function DrawerLine({ item, active, onClick, leading }: { item: PhoneNavItem; active: boolean; onClick: () => void; leading?: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={`drawer-item-${item.id}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'pressable flex min-h-12 w-full items-center gap-3.5 rounded-xl px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'bg-muted text-foreground' : 'text-foreground',
      )}
    >
      {leading ?? <NavDoodleIcon icon={item.icon} active={active} size={24} strokeWidth={active ? 2.1 : 1.8} className={cn('flex-shrink-0', NAV_TINT[item.id])} aria-hidden />}
      <span className="relative whitespace-nowrap">
        <NavLabel className="text-title3 font-normal leading-none">{item.label}</NavLabel>
      </span>
    </button>
  );
}
