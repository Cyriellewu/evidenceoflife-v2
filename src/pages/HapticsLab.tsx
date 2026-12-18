import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { swipeHaptic, switchLabelHaptic } from '@/lib/haptics';

// Diagnostic page: try each way a web app can ask iOS for a haptic tick, on the
// owner's own phone, and see which one actually buzzes. Nothing is stored.

/** ios-haptics style: a throwaway hidden switch in <head>, clicked once, then removed. */
function throwawaySwitch() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.appendChild(input);
  document.head.appendChild(label);
  label.click();
  document.head.removeChild(label);
}

/** Click the hidden switch input itself rather than its label. */
function directInputClick() {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.style.cssText = 'position:fixed;left:0;bottom:0;width:44px;height:28px;opacity:0.01;';
  document.body.appendChild(input);
  input.click();
  window.setTimeout(() => input.remove(), 500);
}

function vibrate() {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(30);
}

export const HAPTIC_METHODS = [
  { id: 'app', label: 'A · App as shipped (swipe tick)', run: swipeHaptic },
  { id: 'label', label: 'B · On-screen switch label', run: switchLabelHaptic },
  { id: 'throwaway', label: 'C · Throwaway hidden switch', run: throwawaySwitch },
  { id: 'input', label: 'D · Click the switch input directly', run: directInputClick },
  { id: 'vibrate', label: 'E · navigator.vibrate', run: vibrate },
] as const;

export default function HapticsLab() {
  const [last, setLast] = useState<string | null>(null);
  const env = useMemo(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    return [
      ['vibrate', typeof navigator.vibrate],
      ['standalone', String(nav.standalone ?? window.matchMedia?.('(display-mode: standalone)').matches ?? false)],
      ['userAgent', navigator.userAgent],
    ];
  }, []);

  return (
    <div className="min-h-screen bg-background px-4 pb-16 pt-[calc(env(safe-area-inset-top)+1rem)] text-foreground">
      <div className="mx-auto max-w-md">
        <Link to="/" className="inline-flex items-center gap-1 text-footnote text-muted-foreground">
          <ArrowLeft size={14} /> Back
        </Link>
        <h1 className="mt-3 text-title3 font-semibold">Haptics check</h1>
        <p className="mt-1 text-footnote text-muted-foreground">
          Tap each button and note which ones you feel. Then try the real switch at the bottom: if even that one does not buzz, iOS is not giving haptics to web apps here.
        </p>

        <div className="mt-5 space-y-2">
          {HAPTIC_METHODS.map(m => (
            <button
              key={m.id}
              type="button"
              data-testid={`haptic-${m.id}`}
              onClick={() => { m.run(); setLast(m.label); }}
              className="flex h-12 w-full items-center rounded-2xl border border-border bg-[hsl(var(--surface-soft))] px-4 text-left text-subhead font-medium"
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="mt-2 min-h-5 text-caption text-muted-foreground" aria-live="polite">
          {last ? `Last tapped: ${last}` : ''}
        </p>

        <label className="mt-5 flex items-center justify-between rounded-2xl border border-border px-4 py-3 text-subhead">
          <span>F · Real switch (tap it yourself)</span>
          {/* @ts-expect-error -- `switch` is a WebKit-only boolean attribute */}
          <input type="checkbox" switch="" data-testid="haptic-real-switch" />
        </label>

        <dl className="mt-6 space-y-1 text-caption text-muted-foreground">
          {env.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="w-20 shrink-0">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
