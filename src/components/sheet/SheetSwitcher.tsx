import { SlashedTabs } from '@/components/SlashedTabs';

export interface SheetSwitcherOption<K extends string> {
  key: K;
  label: string;
}

/**
 * Title used when two related sheets share one nav entry (Deadlines + Habits),
 * rendered in place of the sheet title. The same slashed pair as the desktop
 * Tasks / Recap switch: current word in ink, the other muted, no underline
 * (owner, 2026-12-24).
 */
export function SheetSwitcher<K extends string>({
  options,
  value,
  onChange,
}: {
  options: SheetSwitcherOption<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <SlashedTabs<K>
      ariaLabel={options.map(o => o.label).join(' / ')}
      value={value}
      onChange={onChange}
      options={options.map(o => ({ value: o.key, label: o.label }))}
    />
  );
}
