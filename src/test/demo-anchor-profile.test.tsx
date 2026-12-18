import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileView } from '@/components/views/ProfileView';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockRejectedValue(new Error('offline')) }, from: vi.fn() },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/components/today/LifeHeatmap', () => ({ LifeHeatmap: () => null }));
vi.mock('@/components/views/LifeCalendar', () => ({ LifeCalendar: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

const m = (id: string, hh: string, text: string): Moment => ({
  id, date: '2026-04-08', createdAt: `2026-04-08T${hh}:00`, text, photos: [],
});
const moments = [m('1', '09:00', 'Walked the canal'), m('2', '12:00', 'Lunch'), m('3', '15:00', 'Read at the library')];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
});
afterEach(() => vi.useRealTimers());

describe('Profile Life Replay in the public demo', () => {
  it('replays the demo day, not the (empty) real date', async () => {
    render(<ProfileView stats={{ daysRecorded: 1, momentsCaptured: 3, placesVisited: 0, tasksDone: 0 }} moments={moments} dayRecords={new Map()} getMomentsForDate={() => []} />);
    fireEvent.click(screen.getByRole('button', { name: /Replay today/ }));
    await waitFor(() => expect(screen.queryByText(/Putting it together/)).toBeNull());
    expect(screen.queryByText(/Need at least 3 activities/)).toBeNull();
  });
});
