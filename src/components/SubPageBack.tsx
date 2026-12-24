import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * The way back from a phone sub-page (Upcoming, Notes, the keepsake album) in
 * the top bar's leading slot (#mobile-nav-leading). Not drawn: the owner goes
 * back with the left-edge swipe or the phone's Back (owner, 2026-12-24: "just
 * let me swipe back, no back-to-today mark"), like the Map's stamp album. It
 * stays a real button for keyboard and screen-reader users and shows itself
 * only while focused. Renders nothing where that bar is hidden (desktop has
 * the side nav).
 */
export function SubPageBack({ label, onBack }: { label: string; onBack: () => void }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.getElementById('mobile-nav-leading');
    setSlot(el && el.offsetParent !== null ? el : null);
  }, []);
  if (!slot) return null;
  return createPortal(
    <button
      type="button"
      onClick={onBack}
      data-testid="subpage-back"
      className="sr-only focus-visible:not-sr-only focus-visible:-ml-1.5 focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:rounded-lg focus-visible:px-1.5 focus-visible:font-handwriting focus-visible:text-callout focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </button>,
    slot,
  );
}
