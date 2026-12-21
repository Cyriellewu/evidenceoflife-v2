import { readFileSync } from 'node:fs';
import { useEffect, useRef } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';
import { DETAIL_SEPARATOR } from '@/components/views/today/todayHelpers';

// Integration tests for TodayView's daily capture flows. The real component is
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
// The composer's "here" lookup is a chain of awaits (lazy imports, position,
// reverse geocode, gazetteer chunk) ending in autoFillCapturePlace, after which
// TodayView sets the chip synchronously. Tests await that real hand-off instead
// of polling the DOM against findBy's 1 s wall-clock budget, which a loaded CI
// box can exceed just rendering TodayView twice. The real function still runs.
const { placeChosen } = vi.hoisted(() => {
  let waiters: Array<() => void> = [];
  return {
    placeChosen: {
      next: () => new Promise<void>(resolve => { waiters.push(resolve); }),
      fire: () => { const w = waiters; waiters = []; w.forEach(resolve => resolve()); },
    },
  };
});
vi.mock('@/lib/capturePlace', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/capturePlace')>();
  return {
    ...real,
    autoFillCapturePlace: (...args: Parameters<typeof real.autoFillCapturePlace>) => {
      try { return real.autoFillCapturePlace(...args); } finally { placeChosen.fire(); }
    },
  };
});

// The cut-out model and canvas work: faked at the edge. The real keepsake pipeline
// (analyse, compose the die-cut edge, pick the object) runs on top of them.
const segmentImage = vi.fn();
const cutOutAvailable = vi.fn(() => true);
vi.mock('@/lib/sticker/segment', () => ({ segmentImage: (...a: unknown[]) => segmentImage(...a), cutOutAvailable: () => cutOutAvailable() }));
vi.mock('@/lib/sticker/image', () => ({
  loadPhoto: async () => ({ pixels: { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(200) }, url: 'blob:photo' }),
  cropToContent: (b: unknown) => b,
  pixelsToWebpBlob: async () => new Blob(['webp-bytes'], { type: 'image/webp' }),
  resolveInkColor: () => [10, 10, 10],
}));

// The day-route card draws a Leaflet map, which needs real layout; not testable in jsdom.
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { useMoments } from '@/hooks/useMoments';
import { showUndoToast } from '@/lib/undoToast';
import { Toaster } from '@/components/ui/toaster';
import { resetKeepsakeJobs } from '@/lib/keepsakeJobs';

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
  window.history.replaceState(null, '', '/');
});

/** The old desktop scrapbook (paper slips, masonry, hour ruler) is kept behind ?todayLayout=scatter. */
const useScatterLayout = () => window.history.replaceState(null, '', '/?todayLayout=scatter');

// Type into the composer and wait until the auto "here" place has been chosen
// and rendered (inside act, so React has flushed the chip when this returns).
async function typeAndAwaitPlace(value: string) {
  const chosen = placeChosen.next();
  fireEvent.change(screen.getByPlaceholderText('What happened?'), { target: { value } });
  await act(() => chosen);
}

describe('TodayView quick capture', () => {
  it('sends typed text with the auto-attached place chip to onAddMoment', async () => {
    const { onAddMoment } = renderToday();
    // The place chip is attached automatically once a draft exists.
    await typeAndAwaitPlace('Iced latte by the window');
    expect(screen.getByText('Joe Coffee')).toBeInTheDocument();
    expect(screen.getByText(/· here/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as {
      text?: string; location?: { name: string; lat: number; lng: number; category: string }; photos: string[];
    };
    expect(payload.text).toContain('Iced latte by the window');
    expect(payload.location).toMatchObject({ name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' });
    expect(payload.photos).toEqual([]);

    // Draft clears after a send.
    await waitFor(() => expect(screen.getByPlaceholderText('What happened?')).toHaveValue(''));
  });

  it('still attaches the detected position when reverse geocoding has no name: city, else the gazetteer town, else coordinates', async () => {
    const { reversePlace } = await import('@/lib/geoClient');
    vi.mocked(reversePlace).mockResolvedValueOnce({ name: '', city: 'Hoboken', lat: 40.8, lng: -73.96, category: 'other' });
    const first = renderToday();
    await typeAndAwaitPlace('walk');
    expect(screen.getByText('Hoboken')).toBeInTheDocument();
    first.unmount();

    vi.mocked(reversePlace).mockRejectedValueOnce(new Error('geocoder down'));
    const { onAddMoment } = renderToday();
    await typeAndAwaitPlace('walk');
    expect(screen.getByText('New York')).toBeInTheDocument();
    expect(screen.queryByText(/current location|当前位置/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { location?: { name: string } };
    expect(payload.location?.name).toBe('New York'); // gazetteer city, not '40.8°N 74.0°W'
  });

  it('keeps the lines under the first as the note (they used to be flattened into the title)', async () => {
    const { onAddMoment } = renderToday();
    fireEvent.change(screen.getByPlaceholderText('What happened?'), { target: { value: '好久没看过日出\n山顶很冷\n但值得' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { text?: string };
    expect(payload.text).toBe(`好久没看过日出${DETAIL_SEPARATOR}山顶很冷\n但值得`);
  });

  it('spells brand words right before saving: built-in names and the person\'s own spellings', async () => {
    const { onAddMoment } = renderToday({ vocabulary: ['NYSC 健身'] });
    fireEvent.change(screen.getByPlaceholderText('What happened?'), { target: { value: '回复linkedinin 然后去nysc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { text?: string };
    expect(payload.text).toMatch(/^回复LinkedIn 然后去NYSC/);
  });

  it('does not send an empty draft', () => {
    const { onAddMoment } = renderToday();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    fireEvent.click(send);
    expect(onAddMoment).not.toHaveBeenCalled();
  });

  it('removing the place chip sends the moment without a location', async () => {
    const { onAddMoment } = renderToday();
    await typeAndAwaitPlace('Quiet walk');
    expect(screen.getByText('Joe Coffee')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove place' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(((onAddMoment.mock.calls[0] as unknown[])[0] as { location?: unknown }).location).toBeUndefined();
  });
});

describe('TodayView moment editing', () => {
  const moments = [moment({ id: 'm1', text: 'Morning coffee', photos: ['user/photo-1.jpg'] })];

  it('opens the edit card with the text area before the photo strip, and Save calls the update', async () => {
    const { onEditMoment } = renderToday({}, moments);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit moment' }));

    const textarea = await screen.findByTestId('moment-edit-text');
    expect(textarea).toHaveValue('Morning coffee');
    const below = await screen.findByTestId('composer-below');
    // Text area is first in document order, the photo strip comes after it.
    expect(textarea.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(textarea, { target: { value: 'Morning coffee and a pastry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onEditMoment).toHaveBeenCalledTimes(1);
    const [id, updates] = onEditMoment.mock.calls[0] as unknown as [string, { text?: string; photos?: string[] }];
    expect(id).toBe('m1');
    expect(updates.text).toBe('Morning coffee and a pastry');
    expect(updates.photos).toEqual(['user/photo-1.jpg']);
    // Edit card closes after saving.
    await waitFor(() => expect(screen.queryByTestId('moment-edit-text')).not.toBeInTheDocument());
  });

  it('Escape leaves the moment untouched', async () => {
    const { onEditMoment } = renderToday({}, moments);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit moment' }));
    const textarea = await screen.findByTestId('moment-edit-text');
    fireEvent.change(textarea, { target: { value: 'changed' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('moment-edit-text')).not.toBeInTheDocument());
    expect(onEditMoment).not.toHaveBeenCalled();
  });

  it('Delete in the edit card calls onDeleteMoment with the id and closes the card', async () => {
    const { onDeleteMoment } = renderToday({}, moments);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit moment' }));
    await screen.findByTestId('moment-edit-text');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDeleteMoment).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(screen.queryByTestId('moment-edit-text')).not.toBeInTheDocument());
  });
});

describe('TodayView: choosing the main photo (owner 2026-12-18)', () => {
  const three = [moment({ id: 'm7', text: 'Walk', photos: ['user/a.jpg', 'user/b.jpg', 'user/c.jpg'], timer_seconds: 1800 })];

  it('tap a print, then "Set as main photo" saves the new order through onEditMoment (photos only)', async () => {
    const { onEditMoment } = renderToday({}, three);
    const thumbs = screen.getAllByTestId('photo-thumb');
    fireEvent.click(thumbs[2].querySelector('img')!);
    const viewer = await screen.findByTestId('photo-lightbox');
    fireEvent.click(within(viewer).getByRole('button', { name: 'Set as main photo' }));
    expect(onEditMoment).toHaveBeenCalledTimes(1);
    expect(onEditMoment).toHaveBeenCalledWith('m7', { photos: ['user/c.jpg', 'user/a.jpg', 'user/b.jpg'] });
    // The viewer stays open on the same photo, now the main one: no button, a quiet note instead.
    expect(screen.getByTestId('photo-lightbox')).toBeInTheDocument();
    expect(within(viewer).queryByRole('button', { name: 'Set as main photo' })).toBeNull();
    expect(within(viewer).getByTestId('lightbox-main-note')).toHaveTextContent('Main photo');
  });

  it('the main photo itself offers no button', async () => {
    renderToday({}, three);
    fireEvent.click(screen.getAllByTestId('photo-thumb')[0].querySelector('img')!);
    const viewer = await screen.findByTestId('photo-lightbox');
    expect(within(viewer).queryByRole('button', { name: 'Set as main photo' })).toBeNull();
  });
});

describe('TodayView moment card has one way to edit: the full editor', () => {
  // 30 minutes: long enough to be a card (short plain entries fold into the compact line).
  const plain = [moment({ id: 'm1', text: 'Morning coffee', timer_seconds: 1800 })];
  const noted = [moment({ id: 'm2', text: `Morning coffee${DETAIL_SEPARATOR}Oat milk` })];

  it('tapping the title opens the editor with the title', async () => {
    renderToday({}, plain);
    fireEvent.click(screen.getByText('Morning coffee'));
    const box = await screen.findByTestId('moment-edit-text');
    expect(box).toHaveValue('Morning coffee');
  });

  it('tapping the note opens the editor with the note in its own field, caret at its end', async () => {
    renderToday({}, noted);
    fireEvent.click(screen.getByText('Oat milk'));
    expect(await screen.findByTestId('moment-edit-text')).toHaveValue('Morning coffee');
    const note = screen.getByTestId('moment-edit-note') as HTMLTextAreaElement;
    expect(note).toHaveValue('Oat milk');
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(note.selectionStart).toBe(note.value.length);
  });

  // Owner: "the details of each entry can't be recorded". The note hid on the
  // lines under the title with nothing on screen saying so.
  it('a moment without a note shows a visible "Write a note…" line in its editor, and Save keeps the note', async () => {
    const { onEditMoment } = renderToday({}, plain);
    fireEvent.click(screen.getByText('Morning coffee'));
    expect(await screen.findByTestId('moment-edit-text')).toHaveValue('Morning coffee');
    const note = screen.getByPlaceholderText('Write a note…');
    expect(note).toHaveAttribute('data-testid', 'moment-edit-note');
    fireEvent.change(note, { target: { value: 'Oat milk\nSecond line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const [, updates] = onEditMoment.mock.calls[0] as unknown as [string, { text?: string }];
    expect(updates.text).toBe(`Morning coffee${DETAIL_SEPARATOR}Oat milk\nSecond line`);
  });

  it('a multi-line note round-trips untouched, and a new line typed in the title moves to the note', async () => {
    const multi = [moment({ id: 'm5', text: `Sunrise${DETAIL_SEPARATOR}Cold up top\nWorth it`, timer_seconds: 1800 })];
    const { onEditMoment } = renderToday({}, multi);
    fireEvent.click(screen.getByText('Sunrise'));
    const title = await screen.findByTestId('moment-edit-text');
    expect(title).toHaveValue('Sunrise');
    expect(screen.getByTestId('moment-edit-note')).toHaveValue('Cold up top\nWorth it');
    // Enter on a phone keyboard in the title: the rest goes on to the note, nothing is lost.
    fireEvent.change(title, { target: { value: 'Sunrise\nFirst in ages' } });
    expect(title).toHaveValue('Sunrise');
    expect(screen.getByTestId('moment-edit-note')).toHaveValue('First in ages\nCold up top\nWorth it');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const [, updates] = onEditMoment.mock.calls[0] as unknown as [string, { text?: string }];
    expect(updates.text).toBe(`Sunrise${DETAIL_SEPARATOR}First in ages\nCold up top\nWorth it`);
  });

  it('has no Add note link, Add title placeholder or quick add-photo button', () => {
    renderToday({}, [
      ...plain,
      moment({ id: 'm3', text: '', emoji: '☕', timer_seconds: 1800 }),
      moment({ id: 'm4', text: 'Walk', photos: ['user/w.jpg'], timer_seconds: 1800 }),
    ]);
    expect(screen.queryByTestId('recap-notes-toggle')).toBeNull();
    expect(screen.queryByText('Add title')).toBeNull();
    expect(screen.queryByText('Add note')).toBeNull();
    expect(screen.queryByTestId('moment-add-photo')).toBeNull();
  });

  it('a photo moment shows its place once (the print caption), not again in the text', () => {
    renderToday({}, [moment({ id: 'p9', text: 'Walk', photos: ['user/w.jpg'], location: { name: 'Joe Coffee', lat: 1, lng: 2 } as never, timer_seconds: 1800 })]);
    expect(screen.getAllByText('Joe Coffee')).toHaveLength(1);
    expect(screen.getByTestId('photo-caption')).toHaveTextContent('Joe Coffee');
    expect(screen.queryByTestId('recap-place-chip')).toBeNull();
  });

  it('a place with no photo is handwritten text: no pin icon, no category pill, shown once', () => {
    renderToday({}, [moment({ id: 'q8', text: 'Desk', location: { name: 'Joe Coffee', lat: 1, lng: 2 } as never, tags: ['photo', 'life'], timer_seconds: 1800 })]);
    const chip = screen.getByTestId('recap-place-chip');
    expect(chip.className).toContain('font-handwriting');
    expect(chip.querySelector('svg')).toBeNull();
    expect(screen.getAllByText('Joe Coffee')).toHaveLength(1);
    expect(screen.queryByTestId('recap-tag-chip')).toBeNull();
  });

  it('a moment without a photo keeps its place line', () => {
    renderToday({}, [moment({ id: 'q9', text: 'Desk', location: { name: 'Joe Coffee', lat: 1, lng: 2 } as never, timer_seconds: 1800 })]);
    expect(screen.getByTestId('recap-place-chip')).toHaveTextContent('Joe Coffee');
  });
});

describe('TodayView end-of-timeline Log button', () => {
  it('is gone: the bottom composer is the only way to log', () => {
    renderToday({}, [moment({ id: 'm1' })]);
    expect(screen.queryByRole('button', { name: /\+\s*Log/ })).not.toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('What happened?')).toHaveLength(1);
  });
});

describe('TodayView delete then undo (real useMoments + undo toast)', () => {
  // Index wires TodayView's onDeleteMoment to deleteMoment + showUndoToast
  // (handleDeleteMoment). This harness uses the same wiring with the real
  // demo-mode useMoments hook, the real toast util and the real Toaster.
  function Harness() {
    const { moments, getMomentsForDate, deleteMoment, restoreMoment } = useMoments();
    const { lang } = useLanguage();
    const onDelete = (id: string) => {
      const snapshot = moments.find(m => m.id === id);
      deleteMoment(id);
      if (!snapshot) return;
      showUndoToast({
        description: `Deleted \u201c${snapshot.text}\u201d`,
        undoLabel: lang === 'zh' ? '撤销' : 'Undo',
        onUndo: () => { void restoreMoment(snapshot); },
      });
    };
    return (
      <>
        <TodayView
          selectedDate={DEMO_DAY}
          onSelectedDateChange={vi.fn()}
          getMomentsForDate={getMomentsForDate}
          historyMoments={moments}
          allMoments={moments}
          todayMode="recap"
          onAddMoment={vi.fn()}
          onDeleteMoment={onDelete}
        />
        <Toaster />
      </>
    );
  }

  it('Delete removes the card, the Undo toast appears, and Undo restores it', async () => {
    authValue.isDemo = true;
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const text = 'Sat by the river for ten quiet minutes before heading back to campus.';
    const card = (await screen.findByText(text)).closest('[class~="group/card"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit moment' }));
    await screen.findByTestId('moment-edit-text');
    // Text lookups, not getByRole: a role query walks the whole Recap spread
    // (accessible-name computation on every node) and pushed this past 5s on CI.
    const buttonNamed = (name: string) => Array.from(document.querySelectorAll('button')).find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name) as HTMLButtonElement | undefined;
    const del = buttonNamed('Delete');
    expect(del).toBeTruthy();
    fireEvent.click(del!);

    await waitFor(() => expect(screen.queryByText(text)).not.toBeInTheDocument());
    await waitFor(() => expect(buttonNamed('Undo')).toBeTruthy());
    fireEvent.click(buttonNamed('Undo')!);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('TodayView empty recap', () => {
  it('is one handwritten line on the paper with two actions, no card and no arrow', () => {
    const onOpenVoiceSheet = vi.fn();
    renderToday({ onOpenVoiceSheet });
    expect(screen.queryByText(/Nothing logged yet/)).toBeNull();
    const empty = screen.getByTestId('recap-empty');
    expect(empty.className).not.toMatch(/rounded|shadow|border|bg-/);
    expect(screen.getByTestId('recap-empty-line')).toHaveTextContent('Recap my day');
    expect(screen.getByTestId('recap-empty-line').className).toContain('font-handwriting');
    expect(screen.queryByTestId('recap-empty-card')).toBeNull();
    expect(screen.queryByTestId('doodle-arrow')).toBeNull();
    expect(document.querySelector('.animate-bounce')).toBeNull();

    // "Add today's photos" opens the composer's own photo picker.
    const input = screen.getByTestId('composer-photo-input') as HTMLInputElement;
    const pick = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: "Add today's photos" }));
    expect(pick).toHaveBeenCalled();

    // "Tell me about today" opens the existing voice sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Tell me about today' }));
    expect(onOpenVoiceSheet).toHaveBeenCalledTimes(1);
  });

  it('a past day with no entries invites filling it in, with the same two actions', () => {
    const onOpenVoiceSheet = vi.fn();
    renderToday({ selectedDate: new Date('2026-06-01T12:00:00'), onOpenVoiceSheet });
    expect(screen.getByTestId('recap-empty-line')).toHaveTextContent('Fill in this day');
    expect(screen.queryByText('Recap my day')).toBeNull();
    expect(screen.queryByTestId('doodle-arrow')).toBeNull();
    const input = screen.getByTestId('composer-photo-input') as HTMLInputElement;
    const pick = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByTestId('recap-empty-photos'));
    expect(pick).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('recap-empty-voice'));
    expect(onOpenVoiceSheet).toHaveBeenCalledTimes(1);
  });

  it('circles the demo date in the week strip when the demo is pinned', () => {
    authValue.isDemo = true;
    renderToday({ selectedDate: DEMO_DAY });
    const circles = screen.getAllByTestId('doodle-circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].parentElement).toHaveTextContent('8');
  });
});

describe('TodayView What to eat entry', () => {
  it('Recap on today shows the margin-note entry and clicking calls onOpenFood', () => {
    const onOpenFood = vi.fn();
    renderToday({ onOpenFood });
    const entry = screen.getByRole('button', { name: 'what to eat?' });
    expect(entry).toHaveTextContent('what to eat?');
    fireEvent.click(entry);
    expect(onOpenFood).toHaveBeenCalledTimes(1);
  });

  it('shows on a day with entries too', () => {
    renderToday({ onOpenFood: vi.fn() }, [moment({ id: 'm1' })]);
    expect(screen.getByTestId('recap-food-entry')).toBeInTheDocument();
  });

  it('a past day shows none, and so does a Recap with no opener', () => {
    renderToday({ selectedDate: new Date('2026-06-01T12:00:00'), onOpenFood: vi.fn() });
    expect(screen.queryByTestId('recap-food-entry')).toBeNull();
    cleanup();
    renderToday();
    expect(screen.queryByTestId('recap-food-entry')).toBeNull();
  });
});

describe('TodayView recap timeline doodles', () => {
  const entries = [
    moment({ id: 'a', timer_seconds: 1500, text: 'Breakfast', createdAt: new Date(`${DATE}T09:30:00`).toISOString() }),
    moment({ id: 'b', timer_seconds: 1500, text: 'Walk', createdAt: new Date(`${DATE}T12:00:00`).toISOString() }),
    moment({ id: 'c', timer_seconds: 1500, text: 'Tea', createdAt: new Date(`${DATE}T13:00:00`).toISOString() }),
  ];

  it('lays entries out as paper cards with a sticker and their own time, with an hour ruler and no spine', () => {
    useScatterLayout();
    renderToday({}, entries);
    const stream = screen.getByTestId('recap-stream');
    expect(within(stream).queryAllByTestId('doodle-wavy-line')).toHaveLength(0);
    expect(within(stream).getAllByTestId('recap-ruler').length).toBeGreaterThan(0);
    // The ruler's wrapper is a flex box, so the ruler stretches over the whole section and its marks spread apart.
    for (const wrap of within(stream).getAllByTestId('recap-ruler-wrap')) expect(wrap.className).toMatch(/(^|\s)flex(\s|$)/);
    expect(within(stream).getAllByTestId('recap-entry')).toHaveLength(3);
    const stickers = within(stream).getAllByTestId('recap-sticker');
    expect(stickers).toHaveLength(3);
    expect(stickers.map(el => el.getAttribute('data-sticker'))).toEqual(['meal', 'move', 'coffee']);
    expect(within(stream).queryAllByTestId('doodle-node')).toHaveLength(0);
    for (const time of ['09:30', '12:00', '13:00']) expect(within(stream).getByText(time)).toBeInTheDocument();
  });

  it('puts the doodle day chart at the top, before the stream', () => {
    renderToday({}, entries);
    const block = screen.getByTestId('recap-distribution');
    expect(within(block).getByTestId('doodle-distribution')).toBeInTheDocument();
    expect(block).toHaveTextContent('Your day');
    expect(block).not.toHaveTextContent(/distribution/i);
    const stream = screen.getByTestId('recap-stream');
    expect(stream.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });
});

describe('TodayView hero date', () => {
  it('shows the month name bold and italic (owner: "December 月份要斜体")', () => {
    renderToday();
    const month = screen.getByTestId('today-month');
    expect(month.className).toContain('font-bold');
    expect(month.className).toContain('italic');
    expect(month.className).not.toContain('font-normal');
  });
});

describe('TodayView header date (owner restored it after pm-09)', () => {
  it('shows the big day numeral, the weekday and the month beside the artwork', () => {
    renderToday();
    const header = screen.getByTestId('today-header');
    const month = within(header).getByTestId('today-month');
    expect(month).toHaveTextContent('June');
    const text = header.textContent ?? '';
    // Rejected: a month-only header ("December"). The date and month are both written.
    expect(text).toMatch(/(^|\D)10(\D|$)/);
    expect(text).toMatch(/Wed/);
    expect(text).toMatch(/2026/);
  });
});

describe('TodayView daily painting label (owner: "a bit confusing")', () => {
  it('says what the image is and credits it under the painting, not as a cut-off pill on it', () => {
    renderToday();
    const header = screen.getByTestId('today-header');
    const credit = within(header).getByTestId('today-artwork-credit');
    expect(credit).toHaveTextContent('Painting of the day');
    expect(credit.getAttribute('href')).toMatch(/^https:\/\/www\.artic\.edu\/artworks\/\d+$/);
    // Rejected: a frosted glass pill over the painting that truncated the title.
    expect(credit.className).not.toMatch(/truncate|backdrop-blur|absolute/);
  });

  it('shows no painting label for the owner\'s own header image', () => {
    renderToday({ homepageImageUrl: 'https://example.com/me.jpg' });
    expect(screen.queryByTestId('today-artwork-credit')).not.toBeInTheDocument();
  });
});

describe('TodayView consecutive same-name entries', () => {
  const timed = (id: string, text: string, from: string, to: string, photos: string[] = []) => moment({
    id, text, photos,
    timer_started_at: new Date(`${DATE}T${from}:00`).toISOString(),
    timer_ended_at: new Date(`${DATE}T${to}:00`).toISOString(),
    timer_seconds: (Number(to.slice(0, 2)) * 60 + Number(to.slice(3)) - Number(from.slice(0, 2)) * 60 - Number(from.slice(3))) * 60,
  });

  it('shows back-to-back same-title moments once, with a range, count and all photos', () => {
    renderToday({}, [
      timed('m1', 'Deep work', '09:00', '09:30', ['data:image/png;base64,AAA']),
      timed('m2', 'deep work', '09:30', '10:00', ['data:image/png;base64,BBB']),
    ]);
    expect(screen.getAllByText(/deep work/i)).toHaveLength(1);
    expect(screen.getByText('09:00 → 10:00')).toBeInTheDocument();
    expect(screen.getByTestId('recap-merged-toggle')).toHaveTextContent('2 sessions');
    expect(screen.getByTestId('recap-merged-photos').querySelectorAll('img')).toHaveLength(2);

    // Segments stay reachable: expanding lists each record again.
    fireEvent.click(screen.getByTestId('recap-merged-toggle'));
    expect(screen.getAllByText(/deep work/i).length).toBeGreaterThanOrEqual(3);
  });

  it('keeps same-title moments apart when another entry sits between them', () => {
    renderToday({}, [
      timed('m1', 'Deep work', '09:00', '09:30'),
      timed('m2', 'Lunch', '09:30', '09:50'),
      timed('m3', 'Deep work', '09:50', '10:20'),
    ]);
    expect(screen.getAllByText(/deep work/i)).toHaveLength(2);
    expect(screen.queryByTestId('recap-merged-row')).toBeNull();
  });
});


describe('TodayView recap journal page', () => {
  const at = (hhmm: string) => new Date(`${DATE}T${hhmm}:00`).toISOString();
  const short = (id: string, text: string, hhmm: string, min: number) => moment({
    id, text, createdAt: at(hhmm), timer_seconds: min * 60,
    timer_started_at: at(hhmm), timer_ended_at: new Date(new Date(at(hhmm)).getTime() + min * 60000).toISOString(),
  });
  const SYNTHETIC_PHOTOS = ['data:image/png;base64,AAA', 'data:image/png;base64,BBB', 'data:image/png;base64,CCC', 'data:image/png;base64,DDD', 'data:image/png;base64,EEE'];

  it('a 5-minute plain entry is a mini card on its own, with no tap needed', () => {
    useScatterLayout();
    renderToday({}, [short('c1', 'Coffee', '10:10', 5)]);
    const mini = screen.getByTestId('recap-mini-card');
    expect(mini).toHaveTextContent('Coffee');
    expect(mini).toHaveTextContent('5m');
    expect(screen.queryByTestId('recap-entry')).toBeNull();
  });

  it('short, plain entries become mini cards between the full cards (no compact line, no "+N")', () => {
    useScatterLayout();
    renderToday({}, [
      moment({ id: 'big', text: 'Studio', createdAt: at('09:00'), timer_seconds: 3600 }),
      short('c1', 'Coffee', '10:10', 5),
      short('c2', 'Walk', '10:20', 8),
      moment({ id: 'p', text: 'Pier', photos: ['user/p.jpg'], createdAt: at('10:40') }),
    ]);
    expect(screen.getAllByTestId('recap-entry')).toHaveLength(2);
    const minis = screen.getAllByTestId('recap-mini-card');
    expect(minis).toHaveLength(2);
    expect(minis[0]).toHaveTextContent('Coffee');
    expect(minis[1]).toHaveTextContent('Walk');
    expect(minis[1]).toHaveTextContent('8m');
    expect(screen.queryByTestId('recap-compact-run')).toBeNull();
  });

  it('a long run of plain entries shows every one as a mini card; tapping one lifts it into a full card', () => {
    useScatterLayout();
    renderToday({}, [
      short('c1', 'One', '10:00', 2), short('c2', 'Two', '10:05', 2), short('c3', 'Three', '10:10', 2), short('c4', 'Four', '10:15', 2), short('c5', 'Five', '10:20', 2),
    ]);
    expect(screen.getAllByTestId('recap-mini-card')).toHaveLength(5);
    fireEvent.click(screen.getAllByTestId('recap-mini-card')[1]);
    expect(screen.getAllByTestId('recap-entry')).toHaveLength(1);
    expect(screen.getAllByTestId('recap-mini-card')).toHaveLength(4);
    expect(within(screen.getByTestId('recap-entry')).getByText('Two')).toBeInTheDocument();
  });

  it('a photo moment is a sticker: tape, a level-or-tiny tilt, a cropped print that opens the viewer', async () => {
    renderToday({}, [moment({ id: 'ph', text: 'Pier', photos: ['user/p.jpg'], createdAt: at('10:00') })]);
    expect(screen.getByTestId('recap-washi')).toBeInTheDocument();
    const entry = screen.getByTestId('recap-entry');
    expect(entry).toHaveAttribute('data-look', 'print'); // no box around the photo
    const tilt = parseFloat(screen.getByTestId('recap-print').style.getPropertyValue('--tilt'));
    expect(Math.abs(tilt)).toBeLessThanOrEqual(1.5);
    const thumb = screen.getByTestId('photo-thumb');
    expect(thumb.querySelector('img')!.className).toContain('object-cover');
    expect(thumb.querySelector('img')!.getAttribute('alt')).toBe('Pier 10:00');
    fireEvent.click(thumb.querySelector('img')!);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it.each([
    [2, 'pair', 0],
    [3, 'trio', 0],
    [5, 'trio', 2],
  ])('%i photos draw the %s collage with +%i hidden', (count, variant, more) => {
    renderToday({}, [moment({ id: 'many', text: 'Trip', photos: SYNTHETIC_PHOTOS.slice(0, count), createdAt: at('10:00') })]);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-variant', variant);
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(Math.min(count, 3));
    if (more > 0) expect(screen.getByTestId('recap-collage-more')).toHaveTextContent(`+${more}`);
    else expect(screen.queryByTestId('recap-collage-more')).toBeNull();
  });

  it('puts tape on at most two photo cards, and keeps the DOM in time order', () => {
    renderToday({}, ['08:00', '09:00', '10:00', '11:00'].map((t, i) => moment({ id: `p${i}`, text: `Shot ${i}`, photos: ['user/x.jpg'], createdAt: at(t) })));
    expect(screen.getAllByTestId('recap-washi')).toHaveLength(2);
    const order = screen.getAllByTestId('recap-entry').map(e => e.textContent);
    expect(order.map(t => /Shot (\d)/.exec(t ?? '')?.[1])).toEqual(['0', '1', '2', '3']);
  });

  it('does not repeat the date in a ring: the hero already says it; the stats line keeps the counts', () => {
    renderToday({}, [moment({ id: 'a', text: 'Studio', createdAt: at('09:00'), timer_seconds: 3600 })]);
    expect(screen.queryByTestId('recap-stamp')).toBeNull();
    expect(screen.getByTestId('recap-stats-line')).toHaveTextContent(/1\s*moment/);
  });

  it('small sections share one row of columns on wide pages, each under its own heading, in time order', () => {
    useScatterLayout();
    renderToday({}, [
      moment({ id: 'a', text: 'Lunch', createdAt: at('12:10'), timer_seconds: 25 * 60 }),
      moment({ id: 'b', text: 'Cafe', createdAt: at('15:20'), timer_seconds: 25 * 60 }),
      moment({ id: 'c', text: 'River', createdAt: at('17:40'), timer_seconds: 25 * 60 }),
    ]);
    const row = screen.getByTestId('recap-section-row');
    expect(row.className).toContain('lg:grid-cols-3');
    expect(within(row).getAllByTestId('recap-phase').map(e => e.textContent)).toEqual(['Midday', 'Afternoon', 'Evening']);
    expect(within(row).getAllByTestId('recap-entry')).toHaveLength(3);
  });

  it('wide pages default to one tidy column: diary lines in time order, no hour ruler, no packed section columns', () => {
    renderToday({}, [
      moment({ id: 'a', text: 'Lunch', createdAt: at('12:10'), timer_seconds: 25 * 60 }),
      moment({ id: 'b', text: 'Cafe', createdAt: at('15:20'), timer_seconds: 25 * 60 }),
      moment({ id: 'c', text: 'River', createdAt: at('17:40'), timer_seconds: 25 * 60 }),
    ]);
    const stream = screen.getByTestId('recap-stream');
    expect(stream).toHaveAttribute('data-layout', 'column');
    expect(screen.queryByTestId('recap-section-row')).toBeNull();
    expect(screen.queryByTestId('recap-ruler')).toBeNull();
    expect(screen.getAllByTestId('recap-phase').map(e => e.textContent)).toEqual(['Midday', 'Afternoon', 'Evening']);
    const entries = screen.getAllByTestId('recap-entry');
    expect(entries.map(e => e.getAttribute('data-layout'))).toEqual(['margin', 'margin', 'margin']);
    for (const e of entries) expect(e.innerHTML).not.toMatch(/recap-card/);
  });

  it('?todayLayout=grid writes the entries in two equal, top-aligned columns', () => {
    window.history.replaceState(null, '', '/?todayLayout=grid');
    renderToday({}, [
      moment({ id: 'a', text: 'Studio', createdAt: at('09:00'), timer_seconds: 3600 }),
      moment({ id: 'b', text: 'Pier', createdAt: at('10:00'), timer_seconds: 3000 }),
    ]);
    expect(screen.getByTestId('recap-stream')).toHaveAttribute('data-layout', 'grid');
    const page = screen.getByTestId('recap-page');
    expect(page.className).toContain('lg:grid-cols-2');
    expect(page.className).toContain('lg:items-start');
    expect(page.className).not.toContain('lg:columns-2');
    expect(page.innerHTML).not.toMatch(/translate-x/);
  });

  it('a day of photo moments is a spread: print and text sit side by side in a row, notes share rows, nothing is boxed', () => {
    useScatterLayout();
    renderToday({}, [
      moment({ id: 'p1', text: 'Juicy.', photos: ['user/p.jpg'], createdAt: at('09:00') }),
      moment({ id: 'n1', text: 'Bike map', createdAt: at('09:30'), timer_seconds: 25 * 60 }),
      moment({ id: 'n2', text: 'Call Mom', createdAt: at('10:00'), timer_seconds: 25 * 60 }),
    ]);
    const rows = screen.getAllByTestId('recap-row');
    expect(rows.map(r => r.getAttribute('data-kind'))).toEqual(['mixed', 'small']);
    const prints = screen.getAllByTestId('recap-entry').filter(e => e.getAttribute('data-look') === 'print');
    expect(prints).toHaveLength(1);
    expect(within(prints[0]).getByText('Juicy.')).toBeInTheDocument();
    expect(screen.queryByTestId('recap-card-outline')).toBeNull();
  });

  it('on a phone (layout C), each entry has its own line: prints alternate sides, notes are margin lines with no box', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      renderToday({}, [
        moment({ id: 'n0', text: 'Morning reset', createdAt: at('08:00'), timer_seconds: 25 * 60 }),
        moment({ id: 'n00', text: 'Draft notes', createdAt: at('08:30'), timer_seconds: 25 * 60 }),
        moment({ id: 'p1', text: 'Juicy.', photos: ['user/p.jpg'], createdAt: at('09:00') }),
        moment({ id: 'p2', text: 'Park.', photos: ['user/q.jpg'], createdAt: at('09:10') }),
        moment({ id: 'n1', text: 'Bike map', createdAt: at('09:30'), timer_seconds: 25 * 60 }),
      ]);
      // No two entries share a row, and no hour ruler: every line writes its own time above its words.
      for (const row of screen.getAllByTestId('recap-row')) expect(row.className).not.toContain('grid-cols-2');
      expect(screen.queryByTestId('recap-ruler')).toBeNull();
      // Prints step down the page on alternating sides; the second tucks under the first.
      const prints = screen.getAllByTestId('recap-entry').filter(e => e.getAttribute('data-look') === 'print');
      expect(prints.map(p => p.getAttribute('data-layout'))).toEqual(['cascade', 'cascade']);
      expect(prints.map(p => within(p).getByTestId('recap-print').getAttribute('data-side'))).toEqual(['left', 'right']);
      expect(prints[1].parentElement!.className).toContain('-mt-6');
      expect(prints[0].parentElement!.className).not.toContain('-mt-6');
      // The words are written beside the print, never inside it.
      const words = within(prints[0]).getByTestId('recap-words');
      expect(within(prints[0]).getByTestId('recap-print')).not.toContainElement(words);
      expect(within(words).getByText('Juicy.')).toBeInTheDocument();
      // Notes are diary lines: one hand-drawn rule, the time above the words, no paper box.
      const written = screen.getAllByTestId('recap-entry').filter(e => e.getAttribute('data-look') === 'written');
      expect(written.length).toBe(3);
      for (const w of written) {
        expect(w).toHaveAttribute('data-layout', 'margin');
        expect(within(w).getByTestId('recap-margin-rule')).toBeInTheDocument();
        expect(w.innerHTML).not.toMatch(/recap-card/);
      }
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    }
  });

  it('on a phone, a moment with two photos writes its time and words above the prints, not beside or over them', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      renderToday({}, [moment({ id: 'two', text: 'Two friends', photos: ['user/a.jpg', 'user/b.jpg'], createdAt: at('09:00') })]);
      const entry = screen.getAllByTestId('recap-entry').find(e => e.getAttribute('data-look') === 'print')!;
      expect(entry.className).toContain('flex-col');
      const words = within(entry).getByTestId('recap-words');
      // No paper behind the words (the text-shadow halo only keeps letters clear of a print edge).
      expect(words.className).not.toMatch(/bg-card|(^|\s)shadow|-m[lr]-/);
      expect(within(words).getByText('Two friends')).toBeInTheDocument();
      expect(within(words).getByTestId('recap-time')).toHaveTextContent('09:00');
      expect(within(entry).getByTestId('recap-print')).not.toContainElement(words);
      // Owner (2026-12-17): time and words first, the prints under them.
      expect(entry.firstElementChild).toBe(words);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    }
  });

});

describe('TodayView Cut out runs in the background', () => {
  const pngFile = (name = 'cup.png') => new File(['png-bytes-' + name], name, { type: 'image/png' });
  const pick = (...files: File[]) => fireEvent.change(screen.getByTestId('composer-photo-input'), { target: { files } });
  const attach = async () => {
    pick(pngFile());
    await waitFor(() => expect(document.querySelector('img[src^="data:image/png"]')).not.toBeNull());
  };
  let finish: (r: { width: number; height: number; alpha: Uint8ClampedArray }) => void;
  let fail: (e: Error) => void;
  const slowCutout = () => segmentImage.mockImplementation(() => new Promise((res, rej) => { finish = res; fail = rej; }));
  const objectFound = () => finish({ width: 4, height: 4, alpha: Uint8ClampedArray.from({ length: 16 }, (_, i) => ([5, 6, 9, 10].includes(i) ? 255 : 0)) /* a centred subject */ });
  /** A host that saves into a list the view can read back, like the real Recap does. */
  const hostWithList = () => {
    const list: Moment[] = [];
    const onAddMoment = vi.fn(async (d: { photos: string[]; tags?: string[] }) => {
      const m = moment({ id: 'm-new', text: 'Cup', photos: d.photos, tags: d.tags ?? [] });
      list.push(m);
      return m;
    });
    const view = renderToday({ onAddMoment: onAddMoment as never, getMomentsForDate: (d: string) => list.filter((m) => m.date === d), allMoments: list, historyMoments: list });
    return { ...view, list, onAddMoment };
  };
  const photoEdits = (onEditMoment: ReturnType<typeof vi.fn>) =>
    onEditMoment.mock.calls.filter((c) => Object.prototype.hasOwnProperty.call(c[1] as object, 'photos'));

  beforeEach(() => {
    resetKeepsakeJobs();
    segmentImage.mockReset();
    URL.revokeObjectURL = vi.fn();
    localStorage.clear();
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('eol-keepsake-model-ok', '1');
    slowCutout();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetKeepsakeJobs();
  });

  it('keeps the composer usable while the cut-out runs, with a quiet badge on the photo', async () => {
    renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    expect(await screen.findByTestId('keepsake-progress')).toBeInTheDocument();
    expect(screen.getByTestId('photo-busy')).toHaveTextContent('Cutting out…');
    const input = screen.getByPlaceholderText('What happened?') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'still typing' } });
    expect(input.value).toBe('still typing');
    expect(screen.getByRole('button', { name: 'Send' })).not.toBeDisabled();
  });

  it('Send before it is done saves the original photo, then updates that same moment to the sticker exactly once', async () => {
    const { onEditMoment, onAddMoment } = hostWithList();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    await screen.findByTestId('keepsake-progress');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const first = (onAddMoment.mock.calls[0] as unknown[])[0] as { id?: string; photos: string[]; tags?: string[] };
    expect(first.id).toBeUndefined();
    expect(first.photos[0]).toMatch(/^data:image\/png/);
    expect(first.tags ?? []).not.toContain('keepsake');
    expect(photoEdits(onEditMoment)).toHaveLength(0);
    await waitFor(() => expect(screen.queryByTestId('keepsake-progress')).toBeNull());
    // The composer is free again and does not get the sticker back.
    expect(document.querySelector('img[src^="data:image/webp"]')).toBeNull();

    await act(async () => { objectFound(); });
    await waitFor(() => expect(photoEdits(onEditMoment)).toHaveLength(1));
    const [id, patch] = photoEdits(onEditMoment)[0] as [string, { photos: string[]; tags: string[] }];
    expect(id).toBe('m-new');
    expect(patch.photos).toHaveLength(1);
    expect(patch.photos[0]).toMatch(/^data:image\/webp/);
    expect(patch.tags).toContain('keepsake');
    await new Promise((r) => setTimeout(r, 50));
    expect(photoEdits(onEditMoment)).toHaveLength(1);
    expect(segmentImage).toHaveBeenCalledTimes(1);
  });

  it('a failed cut-out after Send leaves the normal photo alone', async () => {
    const { onEditMoment, onAddMoment } = hostWithList();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    await screen.findByTestId('keepsake-progress');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    await act(async () => { fail(new Error('server down')); });
    await new Promise((r) => setTimeout(r, 50));
    expect(photoEdits(onEditMoment)).toHaveLength(0);
  });

  it('does nothing when the moment was deleted before the sticker arrived', async () => {
    const { onEditMoment, onAddMoment, list } = hostWithList();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    await screen.findByTestId('keepsake-progress');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    list.length = 0; // deleted meanwhile
    await act(async () => { objectFound(); });
    await new Promise((r) => setTimeout(r, 50));
    expect(photoEdits(onEditMoment)).toHaveLength(0);
  });

  describe('auto cut-out (opt-in, server only)', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_CUTOUT_API_URL', 'https://eol-cutout.example.hf.space');
      localStorage.setItem('eol-keepsake-upload-ok', '1');
    });

    it('ON: attaching one photo starts exactly one cut-out without a tap', async () => {
      localStorage.setItem('eol-keepsake-auto', '1');
      renderToday();
      await attach();
      await waitFor(() => expect(segmentImage).toHaveBeenCalledTimes(1));
      expect(await screen.findByTestId('keepsake-progress')).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(segmentImage).toHaveBeenCalledTimes(1);
    });

    it('OFF (the default): nothing runs until Cut out is tapped', async () => {
      renderToday();
      await attach();
      expect(screen.getByRole('switch', { name: 'Auto cut-out' })).toHaveAttribute('aria-checked', 'false');
      await new Promise((r) => setTimeout(r, 50));
      expect(segmentImage).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('keepsake-cut'));
      await waitFor(() => expect(segmentImage).toHaveBeenCalledTimes(1));
    });

    it('ON: two photos never auto-start', async () => {
      localStorage.setItem('eol-keepsake-auto', '1');
      renderToday();
      pick(pngFile('a.png'), pngFile('b.png'));
      await waitFor(() => expect(document.querySelectorAll('img[src^="data:image/png"]').length).toBeGreaterThan(1));
      await new Promise((r) => setTimeout(r, 700));
      expect(segmentImage).not.toHaveBeenCalled();
    });

    it('the choice is remembered across a reload and counts as agreeing to send the photo', async () => {
      localStorage.removeItem('eol-keepsake-upload-ok');
      const first = renderToday();
      await attach();
      fireEvent.click(screen.getByRole('switch', { name: 'Auto cut-out' }));
      expect(localStorage.getItem('eol-keepsake-auto')).toBe('1');
      expect(localStorage.getItem('eol-keepsake-upload-ok')).toBe('1');
      first.unmount();
      cleanup();
      segmentImage.mockClear();
      renderToday();
      await attach();
      await waitFor(() => expect(segmentImage).toHaveBeenCalledTimes(1)); // ON after the "reload", no consent prompt
      expect(screen.queryByTestId('keepsake-confirm')).toBeNull();
      expect(screen.getByRole('switch', { name: 'Auto cut-out' })).toHaveAttribute('aria-checked', 'true');
    });

    it('is not offered without a server', async () => {
      vi.stubEnv('VITE_CUTOUT_API_URL', '');
      localStorage.setItem('eol-keepsake-auto', '1');
      renderToday();
      await attach();
      expect(screen.queryByRole('switch', { name: 'Auto cut-out' })).toBeNull();
      await new Promise((r) => setTimeout(r, 50));
      expect(segmentImage).not.toHaveBeenCalled();
    });
  });
});

describe('TodayView Cut out (keepsake) on the draft photo', () => {
  const at = (hhmm: string) => new Date(`${DATE}T${hhmm}:00`).toISOString();
  const pngFile = () => new File(['png-bytes'], 'cup.png', { type: 'image/png' });
  const objectFound = () => segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: Uint8ClampedArray.from({ length: 16 }, (_, i) => ([5, 6, 9, 10].includes(i) ? 255 : 0)) /* a centred subject */ });
  const pick = (file: File) => fireEvent.change(screen.getByTestId('composer-photo-input'), { target: { files: [file] } });
  const attach = async () => {
    pick(pngFile());
    await waitFor(() => expect(document.querySelector('img[src^="data:image/png"]')).not.toBeNull());
  };

  beforeEach(() => {
    resetKeepsakeJobs();
    segmentImage.mockReset();
    URL.revokeObjectURL = vi.fn();
    localStorage.removeItem('eol-keepsake-model-ok');
    localStorage.removeItem('eol-keepsake-upload-ok');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('the resting composer row has no cut-out button; it appears once one photo is attached', async () => {
    renderToday();
    expect(screen.queryByRole('button', { name: /Cut out/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('What happened?'), { target: { value: 'x' } });
    expect(screen.queryByRole('button', { name: /Cut out/ })).toBeNull();
    await attach();
    expect(screen.getByTestId('keepsake-cut')).toHaveTextContent('Cut out');
    expect(screen.getByTestId('composer-trailing')).not.toContainElement(screen.getByTestId('keepsake-cut'));
  });

  it('is not offered on a phone, where the in-browser model would crash the page', async () => {
    cutOutAvailable.mockReturnValue(false);
    try {
      renderToday();
      await attach();
      expect(screen.queryByTestId('keepsake-cut')).toBeNull();
    } finally {
      cutOutAvailable.mockReturnValue(true);
    }
  });

  it('is not offered with two photos', async () => {
    renderToday();
    await attach();
    pick(pngFile());
    await waitFor(() => expect(document.querySelectorAll('img[src^="data:image/png"]').length).toBeGreaterThan(1));
    expect(screen.queryByTestId('keepsake-cut')).toBeNull();
  });

  it('with a cut-out server: says the photo is sent there and not stored, then cuts out and remembers the answer', async () => {
    vi.stubEnv('VITE_CUTOUT_API_URL', 'https://eol-cutout.example.hf.space');
    objectFound();
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    const confirm = await screen.findByTestId('keepsake-confirm');
    expect(confirm).toHaveTextContent('Send this photo to the cut-out server?');
    expect(confirm).toHaveTextContent(/removes the background/);
    expect(confirm).toHaveTextContent(/not stored/);
    expect(confirm).not.toHaveTextContent(/download/i);
    expect(segmentImage).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Send and cut out' }));
    await waitFor(() => expect(document.querySelector('img[src^="data:image/webp"]')).not.toBeNull());
    expect(localStorage.getItem('eol-keepsake-upload-ok')).toBe('1');
    expect(localStorage.getItem('eol-keepsake-model-ok')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    expect(((onAddMoment.mock.calls[0] as unknown[])[0] as { tags: string[] }).tags).toContain('keepsake');
  });

  it('on a phone with no server: shows a clear note, never asks, never cuts out, keeps the photo', async () => {
    vi.stubEnv('VITE_CUTOUT_API_URL', '');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148');
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    expect(await screen.findByTestId('keepsake-fallback')).toHaveTextContent('Cut out is not available on phones yet');
    expect(screen.queryByTestId('keepsake-confirm')).toBeNull();
    expect(segmentImage).not.toHaveBeenCalled();
    expect(document.querySelector('img[src^="data:image/png"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { tags?: string[]; photos: string[] };
    expect(payload.tags ?? []).not.toContain('keepsake');
    expect(payload.photos[0]).toMatch(/^data:image\/png/);
  });

  it('asks before the one-time model download (desktop, no server), then replaces the photo and saves a keepsake moment with a stable id', async () => {
    objectFound();
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    const confirm = await screen.findByTestId('keepsake-confirm');
    expect(confirm).toHaveTextContent('Download the cut-out model?');
    expect(confirm).toHaveTextContent(/one-time download/);
    expect(confirm).not.toHaveTextContent(/sent|server/i);
    expect(segmentImage).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(document.querySelector('img[src^="data:image/webp"]')).not.toBeNull());
    expect(document.querySelector('img[src^="data:image/png"]')).toBeNull();
    expect(localStorage.getItem('eol-keepsake-model-ok')).toBe('1');
    expect(screen.queryByTestId('keepsake-cut')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { id?: string; tags?: string[]; photos: string[] };
    expect(payload.tags).toContain('keepsake');
    expect(payload.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(payload.photos).toHaveLength(1);
    expect(payload.photos[0]).toMatch(/^data:image\/webp/);
    expect(segmentImage).toHaveBeenCalledTimes(1);
  });

  it('does not ask again once agreed, and the same photo gets the same id', async () => {
    localStorage.setItem('eol-keepsake-model-ok', '1');
    objectFound();
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const { onAddMoment, unmount } = renderToday();
      await attach();
      fireEvent.click(screen.getByTestId('keepsake-cut'));
      expect(screen.queryByTestId('keepsake-confirm')).toBeNull();
      await waitFor(() => expect(document.querySelector('img[src^="data:image/webp"]')).not.toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
      ids.push(((onAddMoment.mock.calls[0] as unknown[])[0] as { id: string }).id);
      unmount();
    }
    expect(ids[0]).toBe(ids[1]);
  });

  it('keeps the original photo (no keepsake tag) and says so when nothing can be cut out', async () => {
    localStorage.setItem('eol-keepsake-model-ok', '1');
    segmentImage.mockRejectedValue(new Error('model failed'));
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    expect(await screen.findByTestId('keepsake-fallback')).toHaveTextContent(/normal photo/);
    expect(document.querySelector('img[src^="data:image/png"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { id?: string; tags?: string[]; photos: string[] };
    expect(payload.id).toBeUndefined();
    expect(payload.tags ?? []).not.toContain('keepsake');
    expect(payload.photos).toHaveLength(1);
    expect(payload.photos[0]).toMatch(/^data:image\/png/);
  });

  it('a landscape (cut-out fills the frame edge to edge) stays a photo and says it looks like a scene', async () => {
    localStorage.setItem('eol-keepsake-model-ok', '1');
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255) });
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByTestId('keepsake-cut'));
    expect(await screen.findByTestId('keepsake-fallback')).toHaveTextContent('This looks like a scene, so it stays a normal photo.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { tags?: string[]; photos: string[] };
    expect(payload.tags ?? []).not.toContain('keepsake');
    expect(payload.photos[0]).toMatch(/^data:image\/png/);
  });

  it('a photo sent without tapping Cut out stays a normal print and never runs the model', async () => {
    const { onAddMoment } = renderToday();
    await attach();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onAddMoment).toHaveBeenCalledTimes(1));
    const payload = (onAddMoment.mock.calls[0] as unknown[])[0] as { id?: string; tags?: string[] };
    expect(payload.id).toBeUndefined();
    expect(payload.tags ?? []).not.toContain('keepsake');
    expect(segmentImage).not.toHaveBeenCalled();
  });

  it('draws a keepsake moment as a sticker with a postmark (place and date) in the Recap', () => {
    renderToday({}, [moment({
      id: 'k1', text: 'Kept the cup', photos: ['data:image/webp;base64,AAAA'], tags: ['keepsake'], createdAt: at('10:00'),
      location: { name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' },
    })]);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-kind', 'sticker');
    const mark = screen.getByTestId('keepsake-postmark');
    expect(mark).toHaveTextContent('Joe Coffee');
    expect(mark).toHaveTextContent('Jun 10');
    expect(screen.getByAltText(/Keepsake: Kept the cup, Joe Coffee, Jun 10/)).toBeInTheDocument();
    // The plumbing tag is never shown as a label.
    expect(screen.queryByText('keepsake')).toBeNull();
  });
});

describe('A dish stuck on from the food wheel', () => {
  const realMatchMedia = window.matchMedia;
  const setReduced = (reduced: boolean) => {
    window.matchMedia = ((q: string) => ({
      matches: reduced && q.includes('reduce'), media: q, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => { window.matchMedia = realMatchMedia; });

  const dish = moment({ id: 'dish-1', text: 'Udon', tags: ['meal', 'dish:udon'] });
  const older = moment({ id: 'dish-0', text: 'Pho', tags: ['meal', 'dish:pho'], createdAt: new Date(`${DATE}T08:00:00`).toISOString() });

  it('is one big die-cut sticker with its time and name written beside it: no card, no paper, no box', () => {
    renderToday({}, [dish]);
    const entry = screen.getByTestId('recap-entry');
    expect(entry).toHaveAttribute('data-look', 'dish');
    expect(entry.innerHTML).not.toMatch(/recap-card|bg-white|data-testid="recap-mini-card"/);
    expect(screen.queryByTestId('recap-mini-card')).toBeNull();
    const sticker = within(entry).getByTestId('recap-sticker');
    expect(sticker).toHaveAttribute('data-sticker', 'dish-udon');
    // Sticker-sized (owner: the 180px dish looked awful): 30% of a phone, never over 120px; the art is the whole sticker.
    expect(within(entry).getByTestId('recap-dish').className).toContain('w-[min(30vw,120px)]');
    expect(within(entry).getByTestId('dish-doodle-udon')).toBeInTheDocument();
    const words = within(entry).getByTestId('recap-words');
    expect(words).toHaveTextContent('09:00');
    expect(words).toHaveTextContent('Udon');
    expect(within(words).getByText('Udon').className).toContain('font-handwriting');
    // The sticker and its words sit side by side.
    expect(entry.className).toContain('flex');
    expect(entry.firstElementChild).toBe(within(entry).getByTestId('recap-dish'));
    expect(entry.lastElementChild).toBe(words);
  });

  it('presses on once, only on the just-stuck entry, and not at all under reduced motion', () => {
    setReduced(false);
    const { unmount } = renderToday({ stuckMomentId: 'dish-1' }, [older, dish]);
    const press = screen.getAllByTestId('recap-dish').filter(el => el.className.includes('dish-stick-on'));
    expect(press).toHaveLength(1);
    expect(press[0].closest('[data-testid="recap-entry"]')).toHaveAttribute('data-entry-id', 'dish-1');
    unmount();

    // Once the one-shot id is cleared, nothing animates (a re-render or an older entry never does).
    const again = renderToday({ stuckMomentId: null }, [older, dish]);
    expect(document.querySelectorAll('.dish-stick-on')).toHaveLength(0);
    again.unmount();

    setReduced(true);
    renderToday({ stuckMomentId: 'dish-1' }, [older, dish]);
    expect(document.querySelectorAll('.dish-stick-on')).toHaveLength(0);
  });

  it('the animation is also gated by prefers-reduced-motion in the stylesheet', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.dish-stick-on \{ animation: dishStickOn 400ms/);
  });

  it('scrolls to the new sticker', async () => {
    setReduced(false);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView;
    renderToday({ stuckMomentId: 'dish-1' }, [older, dish]);
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' }));
    expect(scroll.mock.contexts[0]).toHaveAttribute('data-entry-id', 'dish-1');
  });

  it('opens the one moment editor from the sticker and from its words', async () => {
    renderToday({}, [dish]);
    fireEvent.click(screen.getByRole('button', { name: /Edit moment · Udon/ }));
    await screen.findByTestId('moment-edit-text');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByTestId('moment-edit-text')).not.toBeInTheDocument());
    fireEvent.click(screen.getByText('Udon'));
    await screen.findByTestId('moment-edit-text');
  });
});

describe('Deleting a stuck dish (real useMoments + undo toast)', () => {
  function Harness() {
    const { moments, getMomentsForDate, addMoment, deleteMoment, restoreMoment } = useMoments();
    const added = useRef(false);
    useEffect(() => {
      if (added.current) return;
      added.current = true;
      void addMoment({ date: '2026-04-08', text: 'Udon noodles', photos: [], tags: ['meal', 'dish:udon'] });
    }, [addMoment]);
    const onDelete = (id: string) => {
      const snapshot = moments.find(m => m.id === id);
      deleteMoment(id);
      if (!snapshot) return;
      showUndoToast({
        description: `Deleted “${snapshot.text}”`,
        undoLabel: 'Undo',
        onUndo: () => { void restoreMoment(snapshot); },
      });
    };
    return (
      <>
        <TodayView
          selectedDate={DEMO_DAY}
          onSelectedDateChange={vi.fn()}
          getMomentsForDate={getMomentsForDate}
          historyMoments={moments}
          allMoments={moments}
          todayMode="recap"
          onAddMoment={vi.fn()}
          onDeleteMoment={onDelete}
        />
        <Toaster />
      </>
    );
  }

  it('tap the sticker, Delete in the editor removes it, Undo brings it back', async () => {
    authValue.isDemo = true;
    render(<LanguageProvider><Harness /></LanguageProvider>);
    const buttonNamed = (name: string) => Array.from(document.querySelectorAll('button')).find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name) as HTMLButtonElement | undefined;
    const sticker = await waitFor(() => {
      const el = document.querySelector('[data-look="dish"] [data-testid="recap-dish"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    fireEvent.click(sticker);
    await screen.findByTestId('moment-edit-text');
    const del = buttonNamed('Delete');
    expect(del).toBeTruthy();
    fireEvent.click(del!);

    await waitFor(() => expect(document.querySelector('[data-look="dish"]')).toBeNull());
    await waitFor(() => expect(buttonNamed('Undo')).toBeTruthy());
    fireEvent.click(buttonNamed('Undo')!);
    await waitFor(() => expect(document.querySelector('[data-look="dish"]')).not.toBeNull());
  });
});
