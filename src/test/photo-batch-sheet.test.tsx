process.env.TZ = 'America/New_York';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

import { PhotoBatchSheet } from '@/components/today/PhotoBatchSheet';
import { clusterPhotos, describePhoto } from '@/lib/photoBatch';
import type { PhotoBatch } from '@/hooks/usePhotoBatchOffer';

// Synthetic photos only: tiny fake JPEG bytes and made-up times and places.
const NOW = new Date(2026, 3, 8, 22, 0).getTime();
const LIBRARY = { lat: 40.8075, lng: -73.9626 };
const CAFE = { lat: 40.7306, lng: -73.9866 };

function makeBatch(): PhotoBatch {
  const spec: Array<[string, string, string, { lat: number; lng: number }?]> = [
    ['a', '2026-04-07', '21:10'],
    ['b', '2026-04-08', '11:02', LIBRARY],
    ['c', '2026-04-08', '11:20', LIBRARY],
    ['d', '2026-04-08', '15:00', CAFE],
    ['e', '2026-04-08', '15:05', CAFE],
  ];
  const files = new Map<string, File>();
  const photos = spec.map(([id, dateKey, time, gps]) => {
    files.set(id, new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], `${id}.jpg`, { type: 'image/jpeg' }));
    return describePhoto({ id, exif: { takenAt: { dateKey, time }, ...(gps ? { gps } : {}) } }, { now: NOW, fallbackDateKey: '2026-04-08' });
  });
  return { files, groups: clusterPhotos(photos) };
}

const nameCoords = vi.fn(async (c: { lat: number; lng: number }) =>
  c.lat === LIBRARY.lat ? { name: 'Columbia University', lat: c.lat, lng: c.lng, category: 'other' as const } : null);

function setup(onAddMoment = vi.fn(async (d: { date: string }) => ({ id: `m-${d.date}` }))) {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn();
  render(<PhotoBatchSheet open onOpenChange={onOpenChange} batch={makeBatch()} nameCoords={nameCoords} onAddMoment={onAddMoment} onSaved={onSaved} />);
  return { onAddMoment, onOpenChange, onSaved };
}

const groups = () => screen.getAllByTestId('batch-group');
const counts = () => groups().map(g => within(g).getAllByTestId('batch-photo').length);

beforeEach(() => { nameCoords.mockClear(); });

describe('PhotoBatchSheet', () => {
  it('lists the proposed moments with time, place and photo count, naming each place once', async () => {
    setup();
    expect(counts()).toEqual([1, 2, 2]);
    expect(groups().map(g => within(g).getByTestId('batch-group-time').textContent)).toEqual(['21:10', '11:02–11:20', '15:00–15:05']);
    // The batch spans two days, so each new day gets a date line.
    expect(screen.getAllByTestId('batch-group-date')).toHaveLength(2);
    await screen.findByText('Columbia University');
    // Two places with GPS: two lookups, not one per photo; a failed name leaves the place empty.
    expect(nameCoords).toHaveBeenCalledTimes(2);
    expect(within(groups()[2]).queryByTestId('batch-group-place')).toBeNull();
    // No GPS (the first photo) or no name: a quiet way to add a place, and one line on why.
    expect(within(groups()[0]).getByTestId('batch-add-place')).toBeTruthy();
    expect(within(groups()[2]).getByTestId('batch-add-place')).toBeTruthy();
    expect(screen.getByTestId('batch-no-gps').textContent).toBe('batch.noGps');
  });

  it('never fills a place the photos did not carry', async () => {
    const { onAddMoment } = setup();
    await act(async () => { fireEvent.click(screen.getByTestId('batch-save')); });
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(3));
    const calls = onAddMoment.mock.calls.map(c => c[0] as unknown as Record<string, unknown>);
    expect(calls[0].location).toBeUndefined(); // no GPS in that photo
  });

  it('merges a moment into the one above', () => {
    setup();
    fireEvent.click(within(groups()[2]).getByTestId('batch-merge-up'));
    expect(counts()).toEqual([1, 4]);
  });

  it('splits a moment at a photo and moves and removes photos', () => {
    setup();
    fireEvent.click(within(groups()[1]).getAllByTestId('batch-photo')[1]);
    fireEvent.click(screen.getByTestId('batch-split'));
    expect(counts()).toEqual([1, 1, 1, 2]);

    fireEvent.click(within(groups()[2]).getAllByTestId('batch-photo')[0]);
    fireEvent.click(screen.getByTestId('batch-to-prev'));
    expect(counts()).toEqual([1, 2, 2]);

    fireEvent.click(within(groups()[2]).getAllByTestId('batch-photo')[0]);
    fireEvent.click(screen.getByTestId('batch-remove'));
    expect(counts()).toEqual([1, 2, 1]);
  });

  it('saves one moment per group, in order, on each group\'s own day and time with its caption and place', async () => {
    const { onAddMoment, onOpenChange, onSaved } = setup();
    await screen.findByText('Columbia University');
    fireEvent.change(within(groups()[1]).getByTestId('batch-caption'), { target: { value: 'Morning at the library' } });
    await act(async () => { fireEvent.click(screen.getByTestId('batch-save')); });
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(3));
    const calls = onAddMoment.mock.calls.map(c => c[0] as unknown as Record<string, unknown>);
    expect(calls.map(c => c.date)).toEqual(['2026-04-07', '2026-04-08', '2026-04-08']);
    expect(calls[0]).toMatchObject({ timer_started_at: new Date(2026, 3, 7, 21, 10).toISOString(), timer_ended_at: null, text: undefined });
    expect(calls[1]).toMatchObject({
      text: 'Morning at the library',
      timer_started_at: new Date(2026, 3, 8, 11, 2).toISOString(),
      timer_ended_at: new Date(2026, 3, 8, 11, 20).toISOString(),
      timer_seconds: 18 * 60,
      location: { name: 'Columbia University' },
    });
    expect(calls[2].location).toBeUndefined();
    expect((calls[1].photos as string[])).toHaveLength(2);
    expect((calls[1].photos as string[])[0]).toMatch(/^data:image\/jpeg;base64,/);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSaved).toHaveBeenCalledWith({ dates: ['2026-04-07', '2026-04-08', '2026-04-08'], remaining: [] });
  });

  it('keeps a moment that failed to save on screen and does not claim it was saved', async () => {
    let n = 0;
    const onAddMoment = vi.fn(async () => (++n === 2 ? undefined : { id: `m${n}` }));
    const { onOpenChange, onSaved } = setup(onAddMoment);
    await act(async () => { fireEvent.click(screen.getByTestId('batch-save')); });
    await screen.findByTestId('batch-failed');
    expect(onAddMoment).toHaveBeenCalledTimes(3);
    expect(counts()).toEqual([2]);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onSaved.mock.calls[0][0].dates).toHaveLength(2);
    expect(onSaved.mock.calls[0][0].remaining).toHaveLength(1);
  });
});
