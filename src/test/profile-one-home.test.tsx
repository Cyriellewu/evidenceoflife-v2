import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileView } from '@/components/views/ProfileView';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockRejectedValue(new Error('offline')) }, from: vi.fn() },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

const m = (id: string, hh: string, text: string): Moment => ({
  id, date: '2026-04-08', createdAt: `2026-04-08T${hh}:00`, text, photos: [`${id}.jpg`],
});
const moments = [m('1', '09:00', 'Walked the canal'), m('2', '12:00', 'Lunch'), m('3', '15:00', 'Read at the library')];

// Owner (2026-12-28): Profile and Settings were "very redundant". Each item has one home:
// Life Replay and On this day are on Day › Recap, deadlines on Upcoming, days on Calendar.
describe('Profile keeps only what has no other home', () => {
  it('shows the header, photos and Settings, and none of the sections that live elsewhere', () => {
    render(<ProfileView stats={{ daysRecorded: 1, momentsCaptured: 3, placesVisited: 0, tasksDone: 0 }} moments={moments} />);
    expect(screen.getByTestId('profile-hero')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Photos' })).toBeInTheDocument();
    expect(screen.getByTestId('profile-settings-row')).toBeInTheDocument();
    for (const gone of ['Activity', 'Coming up', 'Recent', 'Look back']) {
      expect(screen.queryByRole('heading', { name: gone })).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /Replay today/ })).toBeNull();
    expect(screen.queryByTestId('profile-cover-print')).toBeNull();
    expect(screen.queryByTestId('recent-timeline')).toBeNull();
    expect(screen.queryByTestId('profile-coming-up')).toBeNull();
  });
});
