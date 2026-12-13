import { useMemo, useState, type ReactNode } from 'react';
import { MapPin, Search, X, Map as MapIcon, Navigation } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { displayPlaceName, isPlaceholderPlaceName } from '@/lib/geoPlaceName';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import type { Moment } from '@/types';

export type PickedPlace = {
  name: string;
  lat: number;
  lng: number;
  category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';
};

type Category = PickedPlace['category'];
const CATEGORIES: Category[] = ['restaurant', 'coffee', 'grocery', 'park', 'museum', 'other'];

function asCategory(value: string | undefined): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'other';
}

const keyOf = (p: { name: string; lat: number; lng: number }) =>
  `${p.name.trim().toLowerCase()}|${p.lat.toFixed(4)}|${p.lng.toFixed(4)}`;

/**
 * Saved places first (already loaded by usePlaces), then places the user has
 * recently logged moments at. The second source is what keeps this useful in
 * demo mode, where the places tables are never read. No new queries.
 */
export function buildPlaceOptions(
  cities: CityWithPlaces[] | undefined,
  moments: Pick<Moment, 'location' | 'createdAt'>[] | undefined,
): PickedPlace[] {
  const seen = new Set<string>();
  const out: PickedPlace[] = [];
  const add = (p: PickedPlace) => {
    if (!p.name?.trim() || isPlaceholderPlaceName(p.name) || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
    const k = keyOf(p);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(p);
  };

  const recent = [...(moments ?? [])]
    .filter(m => m.location)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const saved: { p: PickedPlace; visits: number }[] = [];
  for (const city of cities ?? []) {
    for (const place of city.places) {
      saved.push({
        p: { name: place.name, lat: place.lat, lng: place.lng, category: asCategory(place.category) },
        visits: place.visits.length,
      });
    }
  }
  saved.sort((a, b) => b.visits - a.visits || a.p.name.localeCompare(b.p.name));
  saved.forEach(s => add(s.p));
  recent.forEach(m => add({
    name: m.location!.name,
    lat: m.location!.lat,
    lng: m.location!.lng,
    category: asCategory(m.location!.category),
  }));
  return out;
}

interface PlaceChipPickerProps {
  /** The trigger (the chip's label button). */
  children: ReactNode;
  current: { name: string; lat: number; lng: number } | null;
  options: PickedPlace[];
  lang: string;
  onSelect: (place: PickedPlace) => void;
  onClear: () => void;
  /** Open the full place search (the only way to create a brand-new place). */
  onSearchNew: () => void;
  /** Old behaviour: jump to the Map tab on this place. */
  onViewOnMap?: () => void;
  testId?: string;
}

const MAX_ROWS = 40;

export function PlaceChipPicker({
  children, current, options, lang, onSelect, onClear, onSearchNew, onViewOnMap, testId = 'place-picker',
}: PlaceChipPickerProps) {
  const zh = lang === 'zh';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () => (q ? options.filter(o => o.name.toLowerCase().includes(q)) : options).slice(0, MAX_ROWS),
    [options, q],
  );

  const close = () => { setOpen(false); setQuery(''); };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(''); }}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        data-testid={testId}
        // Portaled outside the editor: a tap here must not count as click-outside (which saves and closes it).
        data-edit-popover="true"
        // Portaled content still bubbles to the card, which starts editing on tap.
        onClick={(e) => e.stopPropagation()}
        className="w-[min(20rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center gap-2 border-b border-border/50 px-3 py-2">
          <Search size={14} className="flex-shrink-0 text-muted-foreground/70" />
          <input
            type="search"
            role="searchbox"
            autoComplete="off"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={zh ? '搜索我的地点' : 'Search my places'}
            aria-label={zh ? '搜索我的地点' : 'Search my places'}
            className="min-w-0 flex-1 bg-transparent text-body text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
          />
        </div>
        <div className="max-h-60 overflow-y-auto py-1" role="listbox" aria-label={zh ? '我的地点' : 'My places'}>
          {rows.length === 0 ? (
            <p className="px-3 py-3 text-footnote text-muted-foreground">
              {q
                ? (zh ? '没有匹配的地点' : 'No saved place matches')
                : (zh ? '还没有保存的地点' : 'No saved places yet')}
            </p>
          ) : rows.map(place => {
            const active = current ? keyOf(place) === keyOf(current) : false;
            return (
              <button
                key={keyOf(place)}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => { onSelect(place); close(); }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-subhead transition-colors hover:bg-[hsl(var(--surface-soft))]',
                  active && 'bg-primary/10',
                )}
              >
                <MapPin size={14} className="flex-shrink-0 text-primary/80" />
                <span className={cn('min-w-0 flex-1 truncate', displayPlaceName(place.name, lang).unnamed && 'italic text-muted-foreground/60')}>{displayPlaceName(place.name, lang).text}</span>
              </button>
            );
          })}
        </div>
        <div className="border-t border-border/50 py-1">
          <button
            type="button"
            onClick={() => { close(); onSearchNew(); }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-subhead text-foreground/90 hover:bg-[hsl(var(--surface-soft))]"
          >
            <Navigation size={14} className="flex-shrink-0 text-muted-foreground" />
            {zh ? '搜索其他地点' : 'Search for another place'}
          </button>
          {current && onViewOnMap && (
            <button
              type="button"
              onClick={() => { close(); onViewOnMap(); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-subhead text-foreground/90 hover:bg-[hsl(var(--surface-soft))]"
            >
              <MapIcon size={14} className="flex-shrink-0 text-muted-foreground" />
              {zh ? '在地图上查看' : 'View on map'}
            </button>
          )}
          {current && (
            <button
              type="button"
              onClick={() => { onClear(); close(); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-subhead text-destructive hover:bg-[hsl(var(--surface-soft))]"
            >
              <X size={14} className="flex-shrink-0" />
              {zh ? '清除地点' : 'Clear place'}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
