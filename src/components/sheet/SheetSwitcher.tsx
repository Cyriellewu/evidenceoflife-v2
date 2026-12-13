import { SlidingSegmented } from '@/components/SlidingSegmented';

export interface SheetSwitcherOption<K extends string> {
  key: K;
  label: string;
}

/**
 * Segmented title used when two related sheets share one nav entry
 * (Notes + Links, Deadlines + Habits). Rendered in place of the sheet title.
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
    <SlidingSegmented<K>
      ariaLabel={options.map(o => o.label).join(' / ')}
      value={value}
      buttonClassName="px-3.5 py-1 text-subhead"
      options={options.map(o => ({ value: o.key, label: o.label, onSelect: () => onChange(o.key) }))}
    />
  );
}
