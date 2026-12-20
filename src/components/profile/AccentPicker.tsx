import { useEffect, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { AccentChoice, AccentOption, CUSTOM_ID } from '@/hooks/useAccentColor';
import { hexToHsl, hslToHex, normalizeHex } from '@/lib/accentColor';

interface EyeDropperLike { open: () => Promise<{ sRGBHex: string }> }
type EyeDropperCtor = new () => EyeDropperLike;

/**
 * Preset swatches, then "your colour" (the remembered custom colour, re-pickable
 * after switching to a preset), then a "Custom" swatch that opens the native
 * picker starting from that colour, and an eyedropper where supported.
 */
/** How long the custom colour must sit still before it is saved to the account. */
const COMMIT_DELAY_MS = 400;

export function AccentPicker({ value, options, customHex: rememberedHex, onChange, onPreview, zh }: {
  value: AccentChoice;
  options: AccentOption[];
  /** The remembered custom colour (kept after picking a preset), if any. */
  customHex?: string | null;
  /** Persists a choice (presets, eyedropper, and the settled custom colour). */
  onChange: (c: AccentChoice) => void;
  /** Live-previews the custom colour while it is dragged, without saving; null drops the preview. */
  onPreview?: (c: AccentChoice | null) => void;
  zh: boolean;
}) {
  // What was dragged/picked here, ahead of the saved value catching up.
  const [draft, setDraft] = useState<string | null>(null);
  const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
  const customSelected = value.id === CUSTOM_ID;
  const ownHex = draft ?? (customSelected && value.hex ? value.hex : null) ?? rememberedHex ?? null;
  const pickerHex = ownHex ?? '#6b7bd6';

  // A colour drag fires an input event per pixel: preview each one, but save to
  // the account once, when the drag settles (or the control loses focus).
  const pending = useRef<{ hex: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const latest = useRef({ onChange, onPreview });
  latest.current = { onChange, onPreview };

  const commitPending = () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    latest.current.onChange({ id: CUSTOM_ID, hex: p.hex });
    latest.current.onPreview?.(null);
  };
  // Leaving the page mid-drag still saves what was picked.
  useEffect(() => commitPending, []);

  const pickCustom = (raw: string) => {
    const hex = normalizeHex(raw);
    if (!hex) return;
    setDraft(hex);
    onChange({ id: CUSTOM_ID, hex });
  };

  const dragCustom = (raw: string) => {
    const hex = normalizeHex(raw);
    if (!hex) return;
    setDraft(hex);
    if (!onPreview) { onChange({ id: CUSTOM_ID, hex }); return; }
    onPreview({ id: CUSTOM_ID, hex });
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { hex, timer: setTimeout(commitPending, COMMIT_DELAY_MS) };
  };

  const eyedrop = async () => {
    if (!EyeDropper) return;
    try {
      const { sRGBHex } = await new EyeDropper().open();
      pickCustom(sRGBHex);
    } catch { /* user cancelled */ }
  };

  const ring = (hsl: string) => ({ boxShadow: `0 0 0 2px hsl(var(--card)), 0 0 0 4px hsl(${hsl})` });

  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
      {options.map(opt => {
        const selected = opt.id === value.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange({ id: opt.id })}
            title={zh ? opt.labelZh : opt.labelEn}
            aria-label={`${opt.labelEn} accent`}
            aria-pressed={selected}
            data-selected={selected ? 'true' : undefined}
            className="h-7 w-7 rounded-full border border-foreground/10 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            style={{ backgroundColor: `hsl(${opt.hsl})`, ...(selected ? ring(opt.hsl) : {}) }}
          />
        );
      })}

      {/* Your colour: the remembered custom pick, one tap to use it again. */}
      {ownHex && (
        <button
          type="button"
          onClick={() => onChange({ id: CUSTOM_ID, hex: ownHex })}
          title={zh ? '我的颜色' : 'Your color'}
          aria-label="Your custom accent"
          aria-pressed={customSelected}
          data-selected={customSelected ? 'true' : undefined}
          data-testid="accent-own"
          className="h-7 w-7 rounded-full border border-foreground/10 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          style={{ backgroundColor: `hsl(${hexToHsl(ownHex)})`, ...(customSelected ? ring(hexToHsl(ownHex)) : {}) }}
        />
      )}

      {/* Custom: a native colour input painted as a round swatch; it opens on your colour. */}
      <label
        title={zh ? (ownHex ? '编辑我的颜色' : '自定义') : (ownHex ? 'Edit your color' : 'Custom')}
        className="relative inline-flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-foreground/10"
        style={{ background: `conic-gradient(${[...options, options[0]].map(o => `hsl(${o.hsl})`).join(', ')})` }}
      >
        <input
          type="color"
          aria-label={zh ? '自定义强调色' : 'Custom accent color'}
          value={hslToHex(hexToHsl(pickerHex))}
          onChange={e => dragCustom(e.target.value)}
          onBlur={commitPending}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <span className="text-footnote text-muted-foreground">{zh ? '自定义' : 'Custom'}</span>

      {EyeDropper && (
        <button
          type="button"
          onClick={() => void eyedrop()}
          aria-label={zh ? '从屏幕取色' : 'Pick color from screen'}
          title={zh ? '从屏幕取色' : 'Pick color from screen'}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary/70 text-foreground hover:bg-secondary"
        >
          <Pipette size={15} />
        </button>
      )}
    </div>
  );
}
