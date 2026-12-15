import { DOCK_REMEASURE_EVENT } from '@/lib/dockMeasure';
import { useEffect, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { DoodleProfile } from '@/components/DoodleIcons';
import { TabType } from '@/types';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import { DoodleRule } from '@/components/DoodleDivider';
import { BrandLogo } from '@/components/BrandLogo';
import { StorageImage } from '@/components/StorageImage';
import { NavRow, NAV_ICON_SIZE } from '@/components/NavRow';
import { SHEET_KEYS_BY_TAB, sheetGroups, sheetItemLabel, tabConfig, type SheetKey } from '@/components/navConfig';
import { AXIS_LOCK_PX, lockAxis, openProgress, shouldClose } from '@/lib/navSwipe';
import { swipeHaptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';

/** Drawer width as a share of the viewport; keep in sync with --nav-w in index.css. */
const NAV_WIDTH_RATIO = 0.8;
/** The pushed card takes this long to settle; html[data-nav-active] outlives it. */
const NAV_SETTLE_MS = 380;

interface MobileNavChromeProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: TabType;
  activeSheet?: SheetKey | null;
  onTabChange: (tab: TabType) => void;
  /** Optional center control (e.g. Tasks | Timeline), like Chat | Work in the reference. */
  centerSlot?: ReactNode;
  /** Drop the visible top bar (Today puts its switcher at the bottom instead). */
  hideBar?: boolean;
  /** Opens the app's voice input sheet; omit to hide the mic button. */
}

/** Collapses the bar when neither portal slot (leading / centre) has content. */
export const MAP_BAR_COLLAPSE =
  '[&:has(#mobile-nav-center:empty):has(#mobile-nav-leading:empty)]:mb-0 [&:has(#mobile-nav-center:empty):has(#mobile-nav-leading:empty)]:border-b-0 [&:has(#mobile-nav-center:empty):has(#mobile-nav-leading:empty)>div]:h-0 [&:has(#mobile-nav-center:empty):has(#mobile-nav-leading:empty)>div]:overflow-hidden';

/**
 * Phone chrome with a push-style drawer: the app shell (.nav-shell in Index)
 * slides right and scales into a rounded card while the nav sits underneath.
 * - Swipe right from the left edge opens it
 * - Swipe left on the nav or the pushed card follows the finger and closes it
 * - Tapping the visible sliver of the card closes it (Radix outside-press)
 */
export function MobileNavChrome({
  open,
  onOpenChange,
  activeTab,
  activeSheet,
  onTabChange,
  centerSlot,
  hideBar = false,
}: MobileNavChromeProps) {
  const { lang, t } = useLanguage();
  const { profile } = useProfile();
  const collapseWhenEmpty = activeTab === 'map' && !activeSheet && !centerSlot;
  const displayName = profile?.display_name?.trim() || 'Demo User';

  // Swipe right from the left edge opens the drawer (phones only; the chrome is md:hidden).
  useEffect(() => {
    if (open) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let committed = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      committed = false;
      tracking = e.touches.length === 1 && t.clientX <= 24 && window.innerWidth < 768;
      startX = t.clientX;
      startY = t.clientY;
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
        onOpenChange(true);
      }
    };
    // touchmove is not a user activation on iOS, so the tick waits for release.
    const onEnd = () => {
      tracking = false;
      if (committed) { committed = false; swipeHaptic(); }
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

  const go = (tab: TabType) => {
    onTabChange(tab);
    onOpenChange(false);
  };

  return (
    <>
      {/* No visible menu button: the drawer opens with the left-edge swipe. This
          invisible edge target is the tap / keyboard / screen-reader route; it
          shows as a small tab when focused. */}
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed left-0 top-1/2 z-[120] h-20 w-2 -translate-y-1/2 rounded-r-full bg-background text-footnote font-semibold text-foreground opacity-0 shadow-soft focus-visible:w-auto focus-visible:px-3 focus-visible:opacity-100 md:hidden"
        aria-label={lang === 'zh' ? '打开菜单' : 'Open menu'}
        aria-haspopup="dialog"
        aria-expanded={open}
      />
      {hideBar ? (
        <div aria-hidden className="h-[env(safe-area-inset-top)] md:hidden" />
      ) : (
      <div
        data-testid="mobile-top-bar"
        className={cn(
          // Opaque: a translucent bar let scrolled text ghost through it.
          'sticky top-0 -mx-2 mb-1 border-b border-border/35 bg-background px-2 md:hidden sm:-mx-3 sm:px-3',
          'pt-[env(safe-area-inset-top)]',
          open ? 'z-[40]' : 'z-[130]',
          // Map world view portals nothing into the bar: collapse it to just
          // the safe-area inset so the globe sits flush at the top.
          collapseWhenEmpty && MAP_BAR_COLLAPSE,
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
      </div>
      )}

      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="nav-drawer-content nav-paper fixed inset-y-0 left-0 z-[220] flex w-[80vw] flex-col outline-none"
          >
            <DialogPrimitive.Title className="sr-only">
              {lang === 'zh' ? '导航' : 'Navigation'}
            </DialogPrimitive.Title>
            <div className="flex items-center gap-3.5 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <BrandLogo variant="mark" alt="" className="h-10 w-10 flex-shrink-0" />
              <span data-testid="drawer-wordmark" className="font-brand truncate text-display font-normal leading-none tracking-normal text-foreground">
                Evidence of life
              </span>
            </div>
            <div data-testid="drawer-header-divider" className="mx-4"><DoodleRule variant={0} className="text-foreground/25" /></div>
            <nav
              aria-label={lang === 'zh' ? '导航' : 'Navigation'}
              className="min-h-0 flex-1 touch-pan-y overflow-y-auto px-3 pb-3 pt-4"
            >
              <div className="space-y-0.5">
                {tabConfig.map(({ id, icon, labelKey }) => (
                  <NavRow
                    key={id}
                    icon={icon}
                    label={t(labelKey)}
                    active={activeTab === id && !activeSheet}
                    onClick={() => go(id)}
                  />
                ))}
              </div>
              <DoodleRule variant={2} className="my-2 text-foreground/25" />
              <div className="space-y-0.5">
                {sheetGroups.flatMap((group) => group.items).map((item) => (
                  <NavRow
                    key={item.id}
                    icon={item.icon}
                    label={sheetItemLabel(item, lang)}
                    active={activeSheet != null && !!SHEET_KEYS_BY_TAB[item.id]?.includes(activeSheet)}
                    onClick={() => go(item.id)}
                  />
                ))}
              </div>
            </nav>
            {/* The profile owns a footer row below the list, so it never overlaps the last rows. */}
            <div
              data-testid="drawer-footer"
              className="shrink-0 border-t border-border/35 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
            >
              <NavRow
                label={displayName}
                active={activeTab === 'profile'}
                aria-label={displayName}
                onClick={() => go('profile')}
                leading={
                  profile?.avatar_url ? (
                    <StorageImage src={profile.avatar_url} alt="" className="h-[22px] w-[22px] flex-shrink-0 rounded-full object-cover" />
                  ) : (
                    <DoodleProfile size={NAV_ICON_SIZE} strokeWidth={1.85} className="flex-shrink-0 text-foreground/70" />
                  )
                }
              />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
