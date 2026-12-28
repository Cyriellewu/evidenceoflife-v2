import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';

// The Recap "Fill in" box (inline insert between two moments) can take a place:
// picked from the place search, or read from a photo's GPS. The real TodayView and
// LocationPopover render; only the network edge (supabase, auth, geo) is faked.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({
  getGeoPosition: vi.fn().mockRejectedValue(new Error('denied')),
  classifyGeoError: () => 'other',
  geoErrorMessage: () => 'no location',
}));
const geo = vi.hoisted(() => ({
  searchPlaces: vi.fn(),
  edgeSearch: vi.fn(),
  nearbyRecommendations: vi.fn(),
  reversePlace: vi.fn(),
}));
vi.mock('@/lib/geoClient', () => ({
  searchPlaces: (...a: unknown[]) => geo.searchPlaces(...a),
  edgeSearch: (...a: unknown[]) => geo.edgeSearch(...a),
  nearbyRecommendations: (...a: unknown[]) => geo.nearbyRecommendations(...a),
  reversePlace: (...a: unknown[]) => geo.reversePlace(...a),
  // Photo GPS is named through namePhotoPlace; same synthetic reply here.
  namePhotoPlace: (...a: unknown[]) => geo.reversePlace(...a),
}));
const exif = vi.hoisted(() => ({ readPhotoExif: vi.fn() }));
vi.mock('@/lib/photoExif', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/photoExif')>();
  return { ...real, readPhotoExif: (...a: unknown[]) => exif.readPhotoExif(...a) };
});
vi.mock('@/components/LocationMapPicker', () => ({ LocationMapPicker: () => null }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { writeCachedGeoCoords } from '@/lib/geoCoords';

const NOW = new Date('2026-06-10T15:00:00');
const DATE = '2026-06-10';
const cafe = { name: 'Blue Cafe', lat: 40.741, lng: -74.001, category: 'coffee' };

function moment(over: Partial<Moment> & { id: string }): Moment {
  return {
    date: DATE, text: 'Morning coffee', photos: [], tags: [],
    createdAt: new Date(`${DATE}T09:00:00`).toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0,
    ...over,
  } as Moment;
}
const moments = [
  moment({ id: 'a', text: 'Morning coffee', createdAt: new Date(`${DATE}T09:00:00`).toISOString() }),
  moment({ id: 'b', text: 'Lunch with Sam', createdAt: new Date(`${DATE}T12:00:00`).toISOString() }),
];

async function openInsert() {
  const onAddMoment = vi.fn(async () => undefined);
  render(
    <LanguageProvider>
      <TodayView
        selectedDate={NOW}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={(d: string) => moments.filter(m => m.date === d)}
        todayMode="recap"
        historyMoments={moments}
        allMoments={moments}
        onAddMoment={onAddMoment}
        onEditMoment={vi.fn()}
        onDeleteMoment={vi.fn()}
      />
    </LanguageProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /Fill in/ }));
  const field = await screen.findByPlaceholderText('What happened then?');
  return { onAddMoment, field };
}

type Payload = { text?: string; photos: string[]; location?: { name: string; lat: number; lng: number; category: string } };
const payloadOf = (fn: ReturnType<typeof vi.fn>) => (fn.mock.calls[0] as unknown[])[0] as Payload;

beforeEach(() => {
  authValue.isDemo = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  writeCachedGeoCoords({ lat: 40.74, lng: -74.0 });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {} });
  geo.searchPlaces.mockReset().mockResolvedValue([cafe]);
  geo.edgeSearch.mockReset().mockResolvedValue([]);
  geo.nearbyRecommendations.mockReset().mockResolvedValue([]);
  geo.reversePlace.mockReset().mockResolvedValue({ name: 'Riverside Park', lat: 40.8, lng: -73.97, category: 'park' });
  exif.readPhotoExif.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Recap "Fill in" place', () => {
  it('has a Place button that searches a place and saves it on the new moment', async () => {
    const { onAddMoment, field } = await openInsert();
    const box = screen.getByTestId('inline-insert');
    fireEvent.click(within(box).getByTestId('inline-insert-place-button'));

    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByRole('searchbox'), { target: { value: 'blue' } });
    fireEvent.click(await within(sheet).findByText('Blue Cafe', {}, { timeout: 3000 }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(box).getByTestId('inline-insert-place').textContent).toContain('Blue Cafe');

    fireEvent.change(field, { target: { value: 'Read a book' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).location).toEqual({ name: 'Blue Cafe', lat: 40.741, lng: -74.001, category: 'coffee' });
  });

  it('fills the place from a photo taken that day, marked as from the photo', async () => {
    exif.readPhotoExif.mockResolvedValue({ takenAt: { dateKey: DATE, time: '10:15' }, gps: { lat: 40.8, lng: -73.97 } });
    const { onAddMoment } = await openInsert();
    fireEvent.change(screen.getByTestId('inline-insert-file'), { target: { files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] } });

    const chip = await screen.findByTestId('inline-insert-place');
    expect(chip.textContent).toContain('Riverside Park');
    expect(chip.textContent).toContain('photo');
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).location?.name).toBe('Riverside Park');
  });

  it('ignores GPS from a photo taken on another day', async () => {
    exif.readPhotoExif.mockResolvedValue({ takenAt: { dateKey: '2026-01-01', time: '10:15' }, gps: { lat: 40.8, lng: -73.97 } });
    await openInsert();
    fireEvent.change(screen.getByTestId('inline-insert-file'), { target: { files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    expect(screen.queryByTestId('inline-insert-place')).toBeNull();
    expect(geo.reversePlace).not.toHaveBeenCalled();
  });

  it('× drops the place, and the moment is saved without one', async () => {
    exif.readPhotoExif.mockResolvedValue({ takenAt: null, gps: { lat: 40.8, lng: -73.97 } });
    const { onAddMoment, field } = await openInsert();
    fireEvent.change(screen.getByTestId('inline-insert-file'), { target: { files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] } });
    const chip = await screen.findByTestId('inline-insert-place');
    fireEvent.click(within(chip).getByRole('button', { name: 'Remove place' }));
    expect(screen.queryByTestId('inline-insert-place')).toBeNull();

    fireEvent.change(field, { target: { value: 'Walk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).location).toBeUndefined();
  });

  it('a chosen place keeps the box open on an outside tap; Cancel clears it for the next Fill in', async () => {
    await openInsert();
    fireEvent.click(within(screen.getByTestId('inline-insert')).getByTestId('inline-insert-place-button'));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByRole('searchbox'), { target: { value: 'blue' } });
    fireEvent.click(await within(sheet).findByText('Blue Cafe', {}, { timeout: 3000 }));
    await screen.findByTestId('inline-insert-place');

    fireEvent.pointerDown(document.body);
    expect(screen.getByPlaceholderText('What happened then?')).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId('inline-insert')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByPlaceholderText('What happened then?')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Fill in/ }));
    await screen.findByPlaceholderText('What happened then?');
    expect(screen.queryByTestId('inline-insert-place')).toBeNull();
  });
});
