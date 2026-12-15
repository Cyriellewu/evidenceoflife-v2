import { useState } from 'react';
import { Pipette } from 'lucide-react';
import { AccentChoice, AccentOption, CUSTOM_ID } from '@/hooks/useAccentColor';
import { hexToHsl, hslToHex, normalizeHex } from '@/lib/accentColor';

interface EyeDropperLike { open: () => Promise<{ sRGBHex: string }> }
type EyeDropperCtor = new () => EyeDropperLike;

/** Preset swatches, a native-picker "Custom" swatch, and an eyedropper where supported. */
export function AccentPicker({ value, options, onChange, zh }: {
  value: AccentChoice;
  options: AccentOption[];
  onChange: (c: AccentChoice) => void;
  zh: boolean;
}) {
  const [lastCustom, setLastCustom] = useState<string>(value.hex ?? '#6b7bd6');
  const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
  const customSelected = value.id === CUSTOM_ID;
  const customHex = customSelected && value.hex ? value.hex : lastCustom;

  const pickCustom = (raw: string) => {
    const hex = normalizeHex(raw);
    if (!hex) return;
    setLastCustom(hex);
    onChange({ id: CUSTOM_ID, hex });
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

      {/* Custom: a native colour input painted as a round swatch. */}
      <label
        title={zh ? '自定义' : 'Custom'}
        className="relative inline-flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-foreground/10"
        style={{
          background: customSelected
            ? `hsl(${hexToHsl(customHex)})`
            : `conic-gradient(${[...options, options[0]].map(o => `hsl(${o.hsl})`).join(', ')})`,
          ...(customSelected ? ring(hexToHsl(customHex)) : {}),
        }}
      >
        <input
          type="color"
          aria-label={zh ? '自定义强调色' : 'Custom accent color'}
          value={hslToHex(hexToHsl(customHex))}
          onChange={e => pickCustom(e.target.value)}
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
