import { useEffect } from 'react';

/**
 * Two looks for the phone's bottom row, picked with ?navLayout=a|b.
 * a: five equal slots, ink icon over a handwritten word; Profile is the 5th word ("Me").
 * b: one slimmer line, icon beside the word for the four places, the avatar at the end.
 */
export type PhoneNavLayout = 'a' | 'b';
export const DEFAULT_PHONE_NAV_LAYOUT: PhoneNavLayout = 'a';

export function readPhoneNavLayout(value: string | null | undefined): PhoneNavLayout {
  return value === 'a' || value === 'b' ? value : DEFAULT_PHONE_NAV_LAYOUT;
}

/** How long the row waits after a text field lets go before it comes back. */
export const PHONE_NAV_RETURN_MS = 350;

/** Height of the row itself (the home-indicator inset is added below it). */
export const PHONE_NAV_ROW: Record<PhoneNavLayout, string> = { a: '3.25rem', b: '2.75rem' };
/** Gap kept between the row and a composer / timer pill floating above it. */
const LIFT_GAP = '0.5rem';
/** The expanded Tasks | Timeline | Recap dock (index.css: html[data-today-switcher] --today-switcher-h). */
const TODAY_DOCK_H = '3.25rem';

const VARS = ['--phone-nav-space', '--phone-nav-lift', '--today-switcher-h', '--today-dock-bottom'] as const;

/**
 * Reserve room for the row without touching the views that float above it.
 * Composers, timer pills and toasts already add `--today-switcher-h` to their
 * bottom offset, and the Today dock sits at `--today-dock-bottom`; while the row
 * shows, both are raised by the row's height (inline on <html>, which wins over
 * the index.css defaults). `--phone-nav-space` shortens the page itself so the
 * last lines and sticky footers end above the row. Removed again while typing
 * (the row hides with the keyboard) and on desktop.
 */
export function usePhoneNavSpace({ visible, layout, todayDockExpanded }: { visible: boolean; layout: PhoneNavLayout; todayDockExpanded: boolean }) {
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const row = PHONE_NAV_ROW[layout];
    root.style.setProperty('--phone-nav-space', `calc(${row} + env(safe-area-inset-bottom))`);
    root.style.setProperty('--phone-nav-lift', `calc(${row} + ${LIFT_GAP})`);
    root.style.setProperty('--today-switcher-h', `calc(var(--phone-nav-lift) + ${todayDockExpanded ? TODAY_DOCK_H : '0px'})`);
    root.style.setProperty('--today-dock-bottom', `calc(env(safe-area-inset-bottom) + ${row} + 0.25rem)`);
    return () => { VARS.forEach((v) => root.style.removeProperty(v)); };
  }, [visible, layout, todayDockExpanded]);
}
