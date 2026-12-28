process.env.TZ = 'America/New_York';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
const auth = { demo: false };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isDemo: auth.demo }) }));
const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } } }));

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

beforeEach(() => { nameCoords.mockClear(); invoke.mockReset(); auth.demo = false; });

describe('PhotoBatchSheet', () => {
  it('lists the proposed moments with a time, a place and the photos, naming each place once', async () => {
    setup();
    expect(counts()).toEqual([1, 2, 2]);
    // The title carries the count; one quiet line per moment: the start time.
    expect(screen.getByTestId('batch-title').textContent).toBe('batch.titleMany');
    expect(groups().map(g => within(g).getByTestId('batch-group-time').textContent)).toEqual(['21:10', '11:02', '15:00']);
    // The batch spans two days, so each new day gets a date line.
    expect(screen.getAllByTestId('batch-group-date')).toHaveLength(2);
    await screen.findByText('Columbia University');
    // Two places with GPS: two lookups, not one per photo; a failed name leaves the place empty.
    expect(nameCoords).toHaveBeenCalledTimes(2);
    expect(within(groups()[2]).queryByTestId('batch-group-place')).toBeNull();
    // No GPS (the first photo) or no name: the place slot just reads "add place". No help paragraph.
    expect(within(groups()[0]).getByTestId('batch-add-place').textContent).toBe('batch.addPlace');
    expect(within(groups()[2]).getByTestId('batch-add-place')).toBeTruthy();
    expect(screen.queryByTestId('batch-no-gps')).toBeNull();
  });

  it('stays simple at rest: no photo counts, no caption fields, no merge chips, one Save and a close', () => {
    const { onOpenChange } = setup();
    expect(screen.queryByTestId('batch-group-count')).toBeNull();
    expect(screen.queryByTestId('batch-subtitle')).toBeNull();
    expect(screen.queryAllByTestId('batch-caption')).toHaveLength(0);
    expect(screen.queryAllByTestId('batch-merge-up')).toHaveLength(0);
    // "About today" is one small text action until tapped.
    expect(screen.getByTestId('about-today-open').textContent).toBe('batch.aboutOpen');
    expect(screen.queryByTestId('about-today-text')).toBeNull();
    expect(screen.queryByTestId('about-today-ai-notice')).toBeNull();
    // Photos sit in one sideways row.
    expect(screen.getAllByTestId('batch-photo-grid')[0].className).toContain('overflow-x-auto');
    expect(screen.getByTestId('batch-save').textContent).toBe('batch.save');
    expect(screen.queryByText('batch.cancel')).toBeNull();
    fireEvent.click(screen.getByTestId('batch-close'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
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
    // Behind the moment's ⋯; the first moment has nothing above to join.
    fireEvent.click(within(groups()[0]).getByTestId('batch-more'));
    expect(within(groups()[0]).queryByTestId('batch-merge-up')).toBeNull();
    fireEvent.click(within(groups()[2]).getByTestId('batch-more'));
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
    // A line is added from the moment's ⋯.
    fireEvent.click(within(groups()[1]).getByTestId('batch-more'));
    fireEvent.click(within(groups()[1]).getByTestId('batch-add-caption'));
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

  describe('About today', () => {
    const captionValues = () => screen.getAllByTestId('batch-caption').map(i => (i as HTMLInputElement).value);
    const split = async (text: string) => {
      if (screen.queryByTestId('about-today-open')) fireEvent.click(screen.getByTestId('about-today-open'));
      fireEvent.change(screen.getByTestId('about-today-text'), { target: { value: text } });
      await act(async () => { fireEvent.click(screen.getByTestId('about-today-split')); });
    };

    it('sends only the text and per-moment time, place name and photo count, then fills the captions to edit and save', async () => {
      invoke.mockResolvedValue({ data: { captions: [
        { index: 0, caption: 'Late walk', place: null },
        { index: 1, caption: 'Picked up the pin', place: null },
        { index: 2, caption: 'Walked around Rockefeller Center', place: 'Rockefeller Center' },
      ] }, error: null });
      const { onAddMoment } = setup();
      await screen.findByText('Columbia University');
      await split('Walk, then picked up the pin, then Rockefeller Center');
      expect(invoke).toHaveBeenCalledTimes(1);
      const [name, { body }] = invoke.mock.calls[0];
      expect(name).toBe('day-split');
      expect(body).toEqual({
        text: 'Walk, then picked up the pin, then Rockefeller Center',
        lang: 'en',
        groups: [
          { index: 0, start: '21:10', end: '21:10', place: null, photos: 1 },
          { index: 1, start: '11:02', end: '11:20', place: 'Columbia University', photos: 2 },
          { index: 2, start: '15:00', end: '15:05', place: null, photos: 2 },
        ],
      });
      expect(JSON.stringify(body)).not.toMatch(/40\.8|-73\.9|data:/); // no coordinates, no photos
      expect(captionValues()).toEqual(['Late walk', 'Picked up the pin', 'Walked around Rockefeller Center']);
      // The place they named, offered in the empty place slot: the third moment's photos have GPS,
      // so the name goes on those coordinates. The named second moment is left alone.
      expect(within(groups()[2]).getByTestId('batch-place-hint-use').textContent).toBe('batch.placeHintAdd');
      fireEvent.click(within(groups()[2]).getByTestId('batch-place-hint-use'));
      expect(within(groups()[2]).getByTestId('batch-group-place').textContent).toBe('Rockefeller Center');
      // Still editable before saving; nothing was saved by the split.
      expect(onAddMoment).not.toHaveBeenCalled();
      fireEvent.change(within(groups()[1]).getByTestId('batch-caption'), { target: { value: 'Picked up my pin' } });
      await act(async () => { fireEvent.click(screen.getByTestId('batch-save')); });
      await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(3));
      const calls = onAddMoment.mock.calls.map(c => c[0] as unknown as Record<string, unknown>);
      expect(calls.map(c => c.text)).toEqual(['Late walk', 'Picked up my pin', 'Walked around Rockefeller Center']);
      expect(calls[2].location).toEqual({ name: 'Rockefeller Center', lat: CAFE.lat, lng: CAFE.lng, category: 'other' });
    });

    it('never replaces a caption the person typed', async () => {
      invoke.mockResolvedValue({ data: { captions: [0, 1, 2].map(index => ({ index, caption: `c${index}`, place: null })) }, error: null });
      setup();
      fireEvent.click(within(groups()[1]).getByTestId('batch-more'));
      fireEvent.click(within(groups()[1]).getByTestId('batch-add-caption'));
      fireEvent.change(within(groups()[1]).getByTestId('batch-caption'), { target: { value: 'my own words' } });
      await split('something');
      expect(captionValues()).toEqual(['c0', 'my own words', 'c2']);
    });

    it('a failed call falls back to the local splitter and says so', async () => {
      invoke.mockResolvedValue({ data: null, error: new Error('500') });
      setup();
      await split('先在家，然后去图书馆，晚上吃火锅');
      expect(screen.getByTestId('about-today-note').textContent).toBe('batch.splitFallback');
      expect(captionValues()).toEqual(['先在家', '去图书馆', '晚上吃火锅']);
    });

    it('tells a signed-in person, next to the split action, that the text goes to an AI service', () => {
      setup();
      fireEvent.click(screen.getByTestId('about-today-open'));
      const about = screen.getByTestId('about-today');
      expect(within(about).getByTestId('about-today-split')).toBeTruthy();
      expect(within(about).getByTestId('about-today-ai-notice').textContent).toBe('batch.splitAiNotice');
      const src = readFileSync(resolve(__dirname, '../hooks/useLanguage.tsx'), 'utf8');
      expect(src).toContain("'batch.splitAiNotice': { zh: '文字会发给 AI 服务来分段', en: 'Your text is sent to an AI service to split it' }");
    });

    it('demo: splits locally without any network call', async () => {
      auth.demo = true;
      setup();
      await split('Library. Then lunch');
      expect(invoke).not.toHaveBeenCalled();
      // A moment the split left empty shows no line at all.
      expect(captionValues()).toEqual(['Library', 'lunch']);
      expect(screen.queryByTestId('about-today-note')).toBeNull();
      // Nothing leaves the device in the demo, so no AI notice.
      expect(screen.queryByTestId('about-today-ai-notice')).toBeNull();
    });
  });
});
