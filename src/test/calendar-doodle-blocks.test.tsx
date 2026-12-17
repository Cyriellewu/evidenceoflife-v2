import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DayView } from '@/components/Calendar/DayView';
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

describe('Calendar event blocks use the shared doodle outline', () => {
  it('Day: block has the wobble outline, aria-hidden, and keeps its title', () => {
    render(<DayView date={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[ev]} />);
    const outline = screen.getByTestId('doodle-block-outline');
    expect(outline).toHaveAttribute('aria-hidden', 'true');
    expect(outline.style.filter).toContain('doodle-block-wobble');
    expect(screen.getByTestId('doodle-wobble-defs')).toBeInTheDocument();
    expect(screen.getByText('Standup')).toBeInTheDocument();
    // The hairline keeps its 1px (transparent) so nothing shifts.
    expect(outline.parentElement!.style.border).toContain('1px solid transparent');
  });
  it('Week: same', () => {
    render(<WeekView currentDate={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[ev]} onDayClick={vi.fn()} />);
    const outline = screen.getByTestId('doodle-block-outline');
    expect(outline).toHaveAttribute('aria-hidden', 'true');
    expect(outline.parentElement!.style.border).toContain('1px solid transparent');
    expect(screen.getByText('Standup')).toBeInTheDocument();
  });
});

describe('Day blocks never clip their own time', () => {
  const at = (id: string, start: string, end: string): ImportedEvent => ({ ...ev, id, title: id, start_time: `${DATE}T${start}:00`, end_time: `${DATE}T${end}:00` } as ImportedEvent);

  it('a block shorter than two lines puts the time on the title line', () => {
    render(<DayView date={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[at('Morning reset', '06:45', '07:00')]} />);
    const inline = screen.getByTestId('day-block-time-inline');
    expect(inline).toHaveTextContent('06:45');
    expect(inline.parentElement).toHaveTextContent('Morning reset');
    expect(screen.queryByTestId('day-block-time')).toBeNull();
  });

  it('a taller block keeps the time on its own line', () => {
    render(<DayView date={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[at('Draft', '09:00', '11:00')]} />);
    expect(screen.getByTestId('day-block-time')).toHaveTextContent('09:00 – 11:00');
    expect(screen.queryByTestId('day-block-time-inline')).toBeNull();
  });
});
