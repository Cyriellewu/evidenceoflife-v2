import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';
import { DETAIL_SEPARATOR } from '@/components/views/today/todayHelpers';

// Integration test for photos on the inline Recap "Fill in" insert. The real component is
// rendered; only the network edge (supabase, auth, geolocation) is faked.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
// Stable identity: hooks key effects on `user`, a fresh object per render would loop.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({
  getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })),
  classifyGeoError: () => 'other',
}));
vi.mock('@/lib/geoClient', () => ({
  reversePlace: vi.fn(async () => ({ name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' })),
}));

// The day-route card draws a Leaflet map, which needs real layout; not testable in jsdom.
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { useMoments } from '@/hooks/useMoments';
import { showUndoToast } from '@/lib/undoToast';
import { Toaster } from '@/components/ui/toaster';

const NOW = new Date('2026-06-10T15:00:00');
const DATE = '2026-06-10';
const DEMO_DAY = new Date('2026-04-08T12:00:00');

function moment(over: Partial<Moment> & { id: string }): Moment {
  return {
    date: DATE,
    text: 'Morning coffee',
    photos: [],
    tags: [],
    createdAt: new Date(`${DATE}T09:00:00`).toISOString(),
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    ...over,
  } as Moment;
}

function renderToday(props: Partial<React.ComponentProps<typeof TodayView>> = {}, moments: Moment[] = []) {
  const handlers = {
    onAddMoment: vi.fn(async () => undefined),
    onEditMoment: vi.fn(),
    onDeleteMoment: vi.fn(),
  };
  const utils = render(
    <LanguageProvider>
      <TodayView
        selectedDate={NOW}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={(d: string) => moments.filter(m => m.date === d)}
        todayMode="recap"
        historyMoments={moments}
        allMoments={moments}
        {...handlers}
        {...props}
      />
    </LanguageProvider>,
  );
  return { ...utils, ...handlers };
}

// CPU-heavy, not timing-dependent: each test renders the whole TodayView and
// runs several role queries over it (jsdom getComputedStyle per element,
// ~170-275 ms per query idle, measured), ~0.6-0.7 s per test idle and 7-8 s
// on a contended CI box. The photo itself is read by FileReader and awaited
// with waitFor, which passed under the same load. Give the file headroom
// instead of letting the 5 s default fail a correct test.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  authValue.isDemo = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {} });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});


describe('Recap inline insert photos', () => {
  const moments = [
    moment({ id: 'a', text: 'Morning coffee', createdAt: new Date(`${DATE}T09:00:00`).toISOString() }),
    moment({ id: 'b', text: 'Lunch with Sam', createdAt: new Date(`${DATE}T12:00:00`).toISOString() }),
  ];

  async function openInsert() {
    const utils = renderToday({}, moments);
    fireEvent.click(await screen.findByRole('button', { name: /Fill in/ }));
    await screen.findByPlaceholderText('What happened then?');
    return utils;
  }

  it('attaches a photo from the picker, shows its thumbnail, and sends it with the new moment', async () => {
    const { onAddMoment } = await openInsert();
    const file = new File(['synthetic-bytes'], 'synthetic.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('inline-insert-file'), { target: { files: [file] } });

    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    fireEvent.change(screen.getByPlaceholderText('What happened then?'), { target: { value: 'Walked the dog' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));

    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { text?: string; photos: string[] };
    expect(payload.text).toBe('Walked the dog');
    expect(payload.photos).toHaveLength(1);
    expect(payload.photos[0]).toMatch(/^data:image\/png;base64,/);
  });

  it('removes an attached photo and can send a photo with no text', async () => {
    const { onAddMoment } = await openInsert();
    const input = screen.getByTestId('inline-insert-file');
    fireEvent.change(input, { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryAllByTestId('photo-thumb')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Log' })).toBeDisabled();

    fireEvent.change(input, { target: { files: [new File(['b'], 'b.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(((onAddMoment.mock.calls[0] as unknown[])[0] as { photos: string[] }).photos).toHaveLength(1);
  });

  it('attaches an image pasted into the field', async () => {
    await openInsert();
    const file = new File(['p'], 'p.png', { type: 'image/png' });
    fireEvent.paste(screen.getByPlaceholderText('What happened then?'), {
      clipboardData: { items: [{ type: 'image/png', getAsFile: () => file }], getData: () => '' },
    });
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
  });
});

describe('Recap inline "Fill in" box: tapping elsewhere', () => {
  const moments = [
    moment({ id: 'a', text: 'Morning coffee', createdAt: new Date(`${DATE}T09:00:00`).toISOString() }),
    moment({ id: 'b', text: 'Lunch with Sam', createdAt: new Date(`${DATE}T12:00:00`).toISOString() }),
  ];
  async function openInsert() {
    renderToday({}, moments);
    fireEvent.click(await screen.findByRole('button', { name: /Fill in/ }));
    return screen.findByPlaceholderText('What happened then?');
  }

  it('closes the box when it is empty', async () => {
    await openInsert();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByPlaceholderText('What happened then?')).toBeNull());
  });

  it('keeps the box (and the draft) once something is typed; × still closes it', async () => {
    const field = await openInsert();
    fireEvent.change(field, { target: { value: 'Walked the dog' } });
    fireEvent.pointerDown(document.body);
    expect(screen.getByPlaceholderText('What happened then?')).toHaveValue('Walked the dog');
    fireEvent.click(within(screen.getByTestId('inline-insert')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByPlaceholderText('What happened then?')).toBeNull());
  });

  it('keeps the box when a photo is attached', async () => {
    await openInsert();
    fireEvent.change(screen.getByTestId('inline-insert-file'), { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1));
    fireEvent.pointerDown(document.body);
    expect(screen.getByPlaceholderText('What happened then?')).toBeInTheDocument();
  });

  it('a tap inside the box does not close it', async () => {
    const field = await openInsert();
    fireEvent.pointerDown(field);
    expect(screen.getByPlaceholderText('What happened then?')).toBeInTheDocument();
  });
});
