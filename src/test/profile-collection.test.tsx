import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
vi.mock('@/components/today/LifeHeatmap', () => ({ LifeHeatmap: () => null }));
vi.mock('@/components/views/LifeCalendar', () => ({ LifeCalendar: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

import { ProfileView } from '@/components/views/ProfileView';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { tabForSheet } from '@/components/navConfig';
import type { Moment } from '@/types';
import { LanguageProvider } from '@/hooks/useLanguage';

const wrap = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);
const stats = { daysRecorded: 0, momentsCaptured: 0, placesVisited: 0, tasksDone: 0 };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});
afterEach(cleanup);

describe('Everyday keepsakes live in Profile, travel stamps in Map', () => {
  it('Profile has one Collection entry that opens the keepsakes page', () => {
    const onOpenCollection = vi.fn();
    wrap(<ProfileView stats={stats} moments={[]} dayRecords={new Map()} getMomentsForDate={() => []} onOpenCollection={onOpenCollection} />);
    expect(screen.getByRole('heading', { name: 'Collection' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('profile-collection'));
    expect(onOpenCollection).toHaveBeenCalledTimes(1);
  });

  const keepsake = (id: string, date: string, place: string) => ({
    id, date, text: 'k', emoji: '☕', photos: [], tags: ['keepsake'], createdAt: `${date}T10:00:00.000Z`,
    location: { name: place, lat: 1, lng: 1, category: 'other' as const },
  }) as Moment;

  it('shows the hint, no stamps, when there are no keepsakes', () => {
    wrap(<ProfileView stats={stats} moments={[]} dayRecords={new Map()} getMomentsForDate={() => []} onOpenCollection={vi.fn()} />);
    expect(screen.getByText('The keepsakes you cut out, with their postmarks.')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-collection-item')).toBeNull();
  });

  it('shows up to 5 real keepsake postmarks, newest first, and tapping one opens the collection', () => {
    const onOpenCollection = vi.fn();
    const moments = [
      keepsake('a', '2025-01-01', 'Joe Coffee'), keepsake('b', '2025-01-02', 'Low Library'), keepsake('c', '2025-01-03', 'Central Park'),
      keepsake('d', '2025-01-04', 'Pier 17'), keepsake('e', '2025-01-05', 'Chelsea Market'), keepsake('f', '2025-01-06', 'Union Square'),
      { ...keepsake('g', '2025-01-07', 'Plain'), tags: ['life'] } as Moment,
    ];
    wrap(<ProfileView stats={stats} moments={moments} dayRecords={new Map()} getMomentsForDate={() => []} onOpenCollection={onOpenCollection} />);
    const items = screen.getAllByTestId('profile-collection-item');
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveAccessibleName(/Union Square/);
    expect(screen.queryByText('The keepsakes you cut out, with their postmarks.')).toBeNull();
    fireEvent.click(items[1]);
    expect(onOpenCollection).toHaveBeenCalledTimes(1);
  });

  it('Profile entry is in Chinese too', () => {
    localStorage.setItem('app-language', 'zh');
    wrap(<ProfileView stats={stats} moments={[]} dayRecords={new Map()} getMomentsForDate={() => []} onOpenCollection={vi.fn()} />);
    expect(screen.getByRole('heading', { name: '收藏' })).toBeInTheDocument();
  });

  it('the locked keepsakes page has no tab switcher and no travel section', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} initialTab="keepsakes" lockTab />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByTestId('travel-section')).toBeNull();
    expect(screen.getByText('Collection')).toBeInTheDocument();
  });

  it('the locked travel page (Map See all) has no tab switcher and no keepsakes', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[]} initialTab="travel" lockTab />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Keepsakes' })).toBeNull();
    expect(screen.queryByTestId('postmark-make-sticker')).toBeNull();
  });

  it('the nav lights Profile on the keepsakes page and Map on the travel page', () => {
    expect(tabForSheet('postmarks', 'keepsakes')).toBe('profile');
    expect(tabForSheet('postmarks', 'travel')).toBe('map');
  });

  it('Index wires Profile to keepsakes and Map to travel, locked', () => {
    const index = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(index).toMatch(/onOpenCollection=\{\(\) => openPostmarks\('keepsakes'\)\}/);
    expect(index).toMatch(/onOpenPostmarks=\{\(\) => openPostmarks\('travel'\)\}/);
    expect(index).toMatch(/tabForSheet\(activeSheet, postmarksTab\)/);
    expect(index).toMatch(/lockTab/);
  });
});
