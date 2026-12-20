import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import type { ReactNode } from 'react';

// "Tell me about this day" (the voice sheet): a recap item can always get or change a place,
// not only when one was spoken and found. Network edge faked.
const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isDemo: false }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/undoToast', () => ({ showUndoToast: () => () => {} }));
vi.mock('@/components/LocationMapPicker', () => ({ LocationMapPicker: () => null }));
vi.mock('@/lib/geolocation', () => ({
  classifyGeoError: () => 'unknown',
  geoErrorMessage: () => 'no location',
  getGeoPosition: vi.fn().mockRejectedValue(new Error('denied')),
}));
vi.mock('@/components/ui/drawer', () => ({
  Drawer: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DrawerContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const geo = vi.hoisted(() => ({ searchPlaces: vi.fn(), edgeSearch: vi.fn(), nearbyRecommendations: vi.fn(), reversePlace: vi.fn() }));
vi.mock('@/lib/geoClient', () => ({
  searchPlaces: (...a: unknown[]) => geo.searchPlaces(...a),
  edgeSearch: (...a: unknown[]) => geo.edgeSearch(...a),
  nearbyRecommendations: (...a: unknown[]) => geo.nearbyRecommendations(...a),
  reversePlace: (...a: unknown[]) => geo.reversePlace(...a),
}));

import { VoiceInputSheet } from '@/components/VoiceInputSheet';
import { writeCachedGeoCoords } from '@/lib/geoCoords';

const NOW = new Date(2026, 11, 12, 14, 30, 0);
const TODAY = '2026-12-12';
const cafe = { name: 'Blue Cafe', lat: 40.741, lng: -74.001, category: 'coffee' };

const mkProps = () => ({
  open: true,
  onOpenChange: vi.fn(),
  selectedDate: TODAY,
  onAddMoment: vi.fn().mockResolvedValue({ id: 'm1' }),
  onAddTodo: vi.fn().mockResolvedValue({ id: 't1' }),
  onAddDue: vi.fn().mockResolvedValue({ id: 'd1' }),
});

async function say(text: string) {
  const input = screen.getByPlaceholderText('chatbot.typePlaceholder');
  await act(async () => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  });
}

async function pickBlueCafe() {
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'blue' } });
  fireEvent.click(await screen.findByText('Blue Cafe', {}, { timeout: 3000 }));
  await waitFor(() => expect(screen.queryByRole('searchbox')).toBeNull());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  Element.prototype.scrollTo = vi.fn();
  sessionStorage.clear();
  writeCachedGeoCoords({ lat: 40.74, lng: -74.0 });
  invoke.mockReset();
  geo.searchPlaces.mockReset().mockResolvedValue([cafe]);
  geo.edgeSearch.mockReset().mockResolvedValue([]);
  geo.nearbyRecommendations.mockReset().mockResolvedValue([]);
  geo.reversePlace.mockReset().mockResolvedValue(null);
});
afterEach(() => { vi.useRealTimers(); });

const LONG = 'This morning I read a book for a while and then had coffee with Amy and talked about the trip';

describe('voice sheet: place on a recap item', () => {
  it('a recap with no spoken place offers Add place and saves the chosen one', async () => {
    invoke.mockResolvedValue({ data: { items: [{ type: 'recap', title: 'Read a book', date: TODAY, start_time: '09:00', duration_minutes: 60, tags: [] }] }, error: null });
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say(LONG);
    await screen.findByText('Read a book', { selector: 'p' });

    const add = screen.getByTestId('voice-item-place');
    expect(add.textContent).toContain('Add place');
    fireEvent.click(add);
    await pickBlueCafe();
    expect(screen.getByTestId('voice-item-place').textContent).toContain('Blue Cafe');

    fireEvent.click(screen.getByText(/chatbot.confirmAll|chatbot.confirm/));
    await waitFor(() => expect(props.onAddMoment).toHaveBeenCalledTimes(1));
    expect(props.onAddMoment.mock.calls[0][0]).toMatchObject({
      location: { name: 'Blue Cafe', lat: 40.741, lng: -74.001, category: 'coffee' },
    });
  });

  it('a spoken place that was not found can be chosen by hand; the note no longer repeats it', async () => {
    geo.searchPlaces.mockImplementation(async ({ q }: { q: string }) => (q === 'blue' ? [cafe] : []));
    invoke.mockResolvedValue({ data: { items: [{ type: 'recap', title: 'Coffee with Amy', place_name: 'the blue place', date: TODAY, start_time: '10:00', duration_minutes: 30, tags: [] }] }, error: null });
    const props = mkProps();
    render(<VoiceInputSheet {...props} />);
    await say(LONG);
    await screen.findByText('Coffee with Amy', { selector: 'p' });
    await waitFor(() => expect(screen.getByTestId('voice-item-place').textContent).toContain('the blue place'));

    fireEvent.click(screen.getByTestId('voice-item-place'));
    await pickBlueCafe();

    fireEvent.click(screen.getByText(/chatbot.confirmAll|chatbot.confirm/));
    await waitFor(() => expect(props.onAddMoment).toHaveBeenCalledTimes(1));
    const payload = props.onAddMoment.mock.calls[0][0];
    expect(payload.location).toMatchObject({ name: 'Blue Cafe' });
    expect(payload.text).not.toContain('📍');
    expect(props.onAddTodo).not.toHaveBeenCalled();
  });

  it('× drops a found place', async () => {
    geo.searchPlaces.mockResolvedValue([cafe]);
    invoke.mockResolvedValue({ data: { items: [{ type: 'recap', title: 'Coffee with Amy', place_name: 'Blue Cafe', date: TODAY, start_time: '10:00', duration_minutes: 30, tags: [] }] }, error: null });
    render(<VoiceInputSheet {...mkProps()} />);
    await say(LONG);
    await waitFor(() => expect(screen.getByTestId('voice-item-place').textContent).toContain('Blue Cafe'));
    const row = screen.getByTestId('voice-item-place').parentElement!;
    fireEvent.click(within(row).getByRole('button', { name: 'Remove place' }));
    expect(screen.getByTestId('voice-item-place').textContent).toContain('Add place');
  });
});
