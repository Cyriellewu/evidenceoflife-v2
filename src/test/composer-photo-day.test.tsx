import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import type { Moment } from '@/types';

// Owner (2026-12-24, US Eastern): viewing a future day (Sun 27th), they added a
// moment with photos taken on the 23rd at 15:34 from the Recap composer. The time
// came from the photo but the moment was filed on the 27th. A photo's capture day
// decides the moment's day; with no photo date the moment is never filed in the future.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
const device = vi.hoisted(() => ({ getGeoPosition: vi.fn(), reversePlace: vi.fn() }));
vi.mock('@/lib/geolocation', () => ({
  getGeoPosition: (...a: unknown[]) => device.getGeoPosition(...a),
  classifyGeoError: () => 'other',
  geoErrorMessage: () => 'no location',
}));
vi.mock('@/lib/geoClient', () => ({
  searchPlaces: vi.fn().mockResolvedValue([]),
  edgeSearch: vi.fn().mockResolvedValue([]),
  nearbyRecommendations: vi.fn().mockResolvedValue([]),
  reversePlace: (...a: unknown[]) => device.reversePlace(...a),
  namePhotoPlace: (...a: unknown[]) => device.reversePlace(...a),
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

const NOW = new Date('2026-12-24T00:09:00'); // Thu, just after midnight
const FUTURE_VIEW = new Date('2026-12-27T12:00:00'); // Sun, tapped in the week strip

type Payload = { text?: string; photos: string[]; date?: string };
type Edit = { timer_started_at?: string | null };

function renderComposer(selectedDate: Date) {
  const onAddMoment = vi.fn(async (d: Payload) => ({ id: 'm-new', ...d }) as unknown as Moment);
  const onEditMoment = vi.fn();
  const onSelectedDateChange = vi.fn();
  render(
    <LanguageProvider>
      <TodayView
        selectedDate={selectedDate}
        onSelectedDateChange={onSelectedDateChange}
        getMomentsForDate={() => []}
        todayMode="recap"
        historyMoments={[]}
        allMoments={[]}
        onAddMoment={onAddMoment as never}
        onEditMoment={onEditMoment}
        onDeleteMoment={vi.fn()}
      />
    </LanguageProvider>,
  );
  return { onAddMoment, onEditMoment, onSelectedDateChange };
}

const jpeg = (name: string) => new File(['jpeg-bytes-' + name], name, { type: 'image/jpeg' });
const pick = (...files: File[]) => fireEvent.change(screen.getByTestId('composer-photo-input'), { target: { files } });
const payloadOf = (fn: ReturnType<typeof vi.fn>) => (fn.mock.calls[0] as unknown[])[0] as Payload;
const localClock = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

beforeEach(() => {
  authValue.isDemo = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'zh');
  sessionStorage.clear();
  exif.readPhotoExif.mockReset().mockResolvedValue(null);
  device.getGeoPosition.mockReset().mockRejectedValue(new Error('denied'));
  device.reversePlace.mockReset().mockResolvedValue(null);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {} });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Recap composer files a photo moment on the photo’s day', () => {
  it('viewing a future day, photos taken on the 23rd at 15:34 file the moment on the 23rd at 15:34, with a toast to jump there', async () => {
    exif.readPhotoExif.mockResolvedValue({ takenAt: { dateKey: '2026-12-23', time: '15:34' } });
    const success = vi.spyOn(toast, 'success');
    const { onAddMoment, onEditMoment, onSelectedDateChange } = renderComposer(FUTURE_VIEW);

    pick(jpeg('a.jpg'), jpeg('b.jpg'));
    const chip = await screen.findByTestId('photo-time-chip');
    expect(chip).toHaveTextContent('15:34');
    expect(chip).toHaveTextContent('12月23日');
    fireEvent.change(screen.getByPlaceholderText('刚刚做了什么？'), { target: { value: '去领了pin.' } });
    await waitFor(() => expect(document.querySelectorAll('img[src^="data:image/jpeg"]').length).toBe(2));
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).date).toBe('2026-12-23');
    expect(payloadOf(onAddMoment).text).toBe('去领了pin.');
    await waitFor(() => expect(onEditMoment).toHaveBeenCalled());
    const [, edit] = onEditMoment.mock.calls[0] as [string, Edit];
    expect(edit.timer_started_at).toBe(new Date('2026-12-23T15:34:00').toISOString());

    await waitFor(() => expect(success).toHaveBeenCalled());
    const [message, opts] = success.mock.calls[0] as [string, { action?: { label: string; onClick: () => void } }];
    expect(message).toBe('记在了 12月23日');
    opts.action!.onClick();
    expect(onSelectedDateChange).toHaveBeenCalledTimes(1);
    const jumped = onSelectedDateChange.mock.calls[0][0] as Date;
    expect([jumped.getFullYear(), jumped.getMonth() + 1, jumped.getDate()]).toEqual([2026, 12, 23]);
  });

  it('a photo taken on the viewed day keeps the viewed day and shows no toast', async () => {
    vi.setSystemTime(new Date('2026-12-23T20:00:00'));
    exif.readPhotoExif.mockResolvedValue({ takenAt: { dateKey: '2026-12-23', time: '15:34' } });
    const success = vi.spyOn(toast, 'success');
    const { onAddMoment, onEditMoment } = renderComposer(new Date('2026-12-23T12:00:00'));

    pick(jpeg('a.jpg'));
    const chip = await screen.findByTestId('photo-time-chip');
    expect(chip).not.toHaveTextContent('12月23日');
    await waitFor(() => expect(document.querySelector('img[src^="data:image/jpeg"]')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).date).toBe('2026-12-23');
    await waitFor(() => expect(onEditMoment).toHaveBeenCalled());
    expect(localClock((onEditMoment.mock.calls[0] as [string, Edit])[1].timer_started_at!)).toBe('15:34');
    expect(success).not.toHaveBeenCalled();
  });

  it('with no photo date, a text moment typed on a future day is filed today (now), never in the future', async () => {
    const success = vi.spyOn(toast, 'success');
    const { onAddMoment, onEditMoment } = renderComposer(FUTURE_VIEW);

    fireEvent.change(screen.getByPlaceholderText('刚刚做了什么？'), { target: { value: '写完了报告' } });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).date).toBe('2026-12-24');
    await waitFor(() => expect(onEditMoment).toHaveBeenCalled());
    expect((onEditMoment.mock.calls[0] as [string, Edit])[1].timer_started_at).toBe(new Date('2026-12-24T00:09:00').toISOString());
    await waitFor(() => expect(success).toHaveBeenCalled());
    expect(success.mock.calls[0][0]).toBe('记在了 12月24日');
  });

  it('a photo with no EXIF on a future day is also filed today', async () => {
    const { onAddMoment } = renderComposer(FUTURE_VIEW);
    pick(jpeg('a.jpg'));
    await waitFor(() => expect(document.querySelector('img[src^="data:image/jpeg"]')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).date).toBe('2026-12-24');
  });

  it('on a past day with no photo date the moment stays on the viewed day', async () => {
    const success = vi.spyOn(toast, 'success');
    const { onAddMoment } = renderComposer(new Date('2026-12-20T12:00:00'));
    fireEvent.change(screen.getByPlaceholderText('刚刚做了什么？'), { target: { value: '补一条' } });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(payloadOf(onAddMoment).date).toBe('2026-12-20');
    expect(success).not.toHaveBeenCalled();
  });
});

describe('Recap composer: a photo moment never takes the device location', () => {
  const columbia = { name: 'Columbia University', lat: 40.8078, lng: -73.9625, category: 'other' };
  beforeEach(() => {
    // Today, standing on campus; the photo was taken at Rockefeller Center but carries no GPS.
    vi.setSystemTime(new Date('2026-12-23T20:00:00'));
    device.getGeoPosition.mockResolvedValue({ lat: columbia.lat, lng: columbia.lng });
    device.reversePlace.mockResolvedValue(columbia);
  });
  const today = new Date('2026-12-23T12:00:00');

  it('a text-only moment still gets the "here" chip', async () => {
    const { onAddMoment } = renderComposer(today);
    fireEvent.change(screen.getByPlaceholderText('刚刚做了什么？'), { target: { value: '上课' } });
    expect(await screen.findByText('Columbia University')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect((payloadOf(onAddMoment) as Payload & { location?: unknown }).location).toMatchObject({ name: 'Columbia University' });
  });

  it('a photo with no GPS saves no place, even when the text came first and "here" was filled', async () => {
    exif.readPhotoExif.mockResolvedValue({ takenAt: { dateKey: '2026-12-23', time: '15:34' } });
    const { onAddMoment } = renderComposer(today);
    fireEvent.change(screen.getByPlaceholderText('刚刚做了什么？'), { target: { value: '看圣诞树' } });
    expect(await screen.findByText('Columbia University')).toBeInTheDocument();
    pick(jpeg('tree.jpg'));
    await waitFor(() => expect(document.querySelector('img[src^="data:image/jpeg"]')).not.toBeNull());
    await waitFor(() => expect(screen.queryByText('Columbia University')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect((payloadOf(onAddMoment) as Payload & { location?: unknown }).location).toBeUndefined();
  });

  it('a photo-only moment with no GPS never looks up the device location', async () => {
    const { onAddMoment } = renderComposer(today);
    pick(jpeg('tree.jpg'));
    await waitFor(() => expect(document.querySelector('img[src^="data:image/jpeg"]')).not.toBeNull());
    await new Promise(r => setTimeout(r, 50));
    expect(device.getGeoPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect((payloadOf(onAddMoment) as Payload & { location?: unknown }).location).toBeUndefined();
  });
});
