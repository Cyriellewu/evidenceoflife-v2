import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WeekView } from '@/components/Calendar/WeekView';
import type { ImportedEvent } from '@/hooks/useImportedEvents';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'deep', setWorkType: vi.fn() }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

const DATE = '2026-04-08';
const ev = {
  id: 'ev1', title: 'Standup', description: null, start_time: `${DATE}T11:00:00`, end_time: `${DATE}T11:45:00`,
  timer_started_at: null, timer_ended_at: null, timer_seconds: null, location: null, source_file: 'x',
  import_batch_id: 'b', is_completed: false, created_at: `${DATE}T00:00:00`,
} as ImportedEvent;

// Calendar › Day now renders the Plan timeline itself: see calendar-day-plan-timeline.test.tsx.
describe('Calendar Week blocks are painted like Plan timeline blocks (pm audit #7)', () => {
  it('Week: same', () => {
    render(<WeekView currentDate={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[ev]} onDayClick={vi.fn()} />);
    expect(screen.getByTestId('doodle-block-outline').getAttribute('data-handdrawn')).toBe('sketch');
    expect(screen.getByTestId('calendar-block-fill')).toBeInTheDocument();
    expect(screen.getByText('Standup')).toBeInTheDocument();
  });
  it('a long title is never clamped with an ellipsis', () => {
    const long = { ...ev, title: 'Quarterly reimbursement paperwork for the Montgomery-Featherstonehaugh offsite' } as ImportedEvent;
    render(<WeekView currentDate={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[long]} onDayClick={vi.fn()} />);
    const title = screen.getByTestId('week-block-title');
    expect(title.style.display).not.toBe('-webkit-box');
    expect(title.className).not.toMatch(/\btruncate\b|line-clamp/);
  });
});
