import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

const leaflet = vi.hoisted(() => ({
  markers: [] as { icon: { className: string; html: string } }[],
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet', () => {
  const layer = () => ({ addTo: () => layer(), clearLayers: () => { leaflet.markers.length = 0; } });
  const L = {
    map: () => {
      const map = {
        setView: () => map, stop: () => {}, remove: () => {}, invalidateSize: () => {}, fitBounds: () => {},
        getZoom: () => 14, getSize: () => ({ x: 390, y: 400 }),
        project: (ll: { lat: number; lng: number }) => ({ ...ll, add: () => ll }),
        unproject: (p: { lat: number; lng: number }) => [p.lat, p.lng],
        panTo: () => {},
      };
      return map;
    },
    layerGroup: () => layer(),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: () => layer(),
    circleMarker: () => layer(),
    divIcon: (o: { className: string; html: string }) => o,
    marker: (_ll: [number, number], o: { icon: { className: string; html: string } }) => {
      leaflet.markers.push({ icon: o.icon });
      return { on: () => {}, addTo: () => layer() };
    },
  };
  return { default: L };
});
vi.mock('@/lib/mapBasemap', () => ({ addBasemap: () => {}, LIFE_MAP_COLOR: '#e8825a' }));
vi.mock('@/lib/routeSync', () => ({
  fetchServerRoutePoints: vi.fn().mockResolvedValue([]),
  deleteServerRouteDay: vi.fn().mockResolvedValue(true),
  mergeRoutePoints: (a: unknown[]) => a,
}));
vi.mock('@/lib/momentPhotos', () => ({ resolveMomentPhotoUrl: async (p: string) => p }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: ({ src }: { src: string }) => <img src={src} alt="" /> }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteCard } from '@/components/views/DayRouteSheet';
import { MemoryHorizonsCard } from '@/components/views/today/MemoryHorizonsCard';
import { fireEvent } from '@testing-library/react';
import { format } from 'date-fns';
import type { Moment } from '@/types';

const today = new Date(2026, 3, 8, 15, 0);
const dayKey = format(today, 'yyyy-MM-dd');
function moment(id: string, hh: number, place: string, lat: number): Moment {
  const at = new Date(2026, 3, 8, hh, 0).toISOString();
  return { id, date: dayKey, text: place, createdAt: at, photos: [], location: { lat, lng: 20, name: place } } as unknown as Moment;
}
const moments = [moment('a', 9, 'Dine', 10), moment('b', 12, 'Park', 11)];

// The owner's journal page has no boxes: a card is a border, a fill or a rounded container.
const BOX = /(^|\s)(border(-\S+)?|bg-card|bg-secondary\S*|bg-muted\S*|rounded-(2xl|3xl|xl|lg)|p-4|shadow\S*)(\s|$)/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(today);
});

describe('Recap left column is written on the page', () => {
  it('Route has no box: no border, fill or big radius around it', async () => {
    render(<DayRouteCard moments={moments} dayKey={dayKey} />);
    const card = await screen.findByTestId('day-route-card');
    expect(card.className).not.toMatch(BOX);
    expect(card.querySelector('[class*="rounded-md"]')).not.toBeNull(); // the map keeps a small radius
  });

  it('Revisit has no box either, and keeps its numbers inline', () => {
    render(<MemoryHorizonsCard moments={moments} selectedDate={today} />);
    const card = screen.getByTestId('memory-horizons');
    expect(card.className).not.toMatch(BOX);
    expect(card.querySelectorAll('dd').length).toBeGreaterThan(0);
  });

  it('Revisit Week / Month / Year are the shared slashed words, not a filled pill or an underline', () => {
    render(<MemoryHorizonsCard moments={moments} selectedDate={today} />);
    const tabs = screen.getByTestId('horizon-tabs');
    expect(tabs).toHaveAttribute('role', 'tablist');
    expect(tabs.className).not.toMatch(/glass|bg-/);
    expect(tabs).toHaveTextContent('Week/Month/Year');
    const [week, month, year] = screen.getAllByRole('tab');
    expect([week, month, year].map(t => t.textContent)).toEqual(['Week', 'Month', 'Year']);
    expect(week).toHaveAttribute('aria-selected', 'true');
    expect(week.className).toContain('text-foreground');
    expect(month.className).toContain('text-muted-foreground');
    expect(tabs.querySelector('[data-testid="sliding-ink"]')).toBeNull();
    fireEvent.click(month);
    expect(month).toHaveAttribute('aria-selected', 'true');
    expect(week).toHaveAttribute('aria-selected', 'false');
  });

  it('Revisit heading and numbers use the type scale (no ad hoc px sizes)', () => {
    render(<MemoryHorizonsCard moments={moments} selectedDate={today} />);
    const card = screen.getByTestId('memory-horizons');
    expect(card.querySelector('h3')!.className).toContain('text-headline');
    expect(card.innerHTML).not.toMatch(/text-\[\d+px\]/);
  });

  it('desktop: Life Replay is written on the page and the side column stays beside the day', () => {
    const src = readFileSync('src/components/views/TodayView.tsx', 'utf8');
    const side = /data-testid="recap-side"[\s\S]*?className="([^"]+)"/.exec(src)!;
    expect(side[1]).toContain('lg:sticky');
    expect(side[1]).not.toMatch(BOX);
    // The side column's LifeReplay is the plain variant (the phone keeps the sticky note).
    const sideBlock = src.slice(side.index, src.indexOf('recapRightColRef}', side.index));
    expect(sideBlock).toContain('variant="plain"');
    // A sticky child needs a non-scrolling ancestor: the Recap paper clips instead of hiding overflow on desktop.
    expect(src).toMatch(/recap-paper[^"]*lg:overflow-x-clip lg:overflow-y-visible/);
  });
});
