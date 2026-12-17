import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft } from 'lucide-react';

/**
 * "‹ Day" / "‹ Map" in the phone top bar's leading slot (#mobile-nav-leading,
 * the spot a Map city's back button uses). Renders nothing where that bar is
 * hidden (desktop has the side nav).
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
      className="-ml-1.5 flex min-h-11 items-center pr-1 font-handwriting text-callout text-primary transition-opacity active:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <ChevronLeft size={20} strokeWidth={2.4} className="-mr-0.5 flex-shrink-0" aria-hidden />
      {label}
    </button>,
    slot,
  );
}
