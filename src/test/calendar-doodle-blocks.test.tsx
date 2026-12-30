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

describe('Calendar blocks are painted like Plan timeline blocks (pm audit #7)', () => {
  it('Day: same pencilled outline, solid fill and texture as Plan, and keeps its title', () => {
    render(<DayView date={new Date(2026, 3, 8)} dayRecords={new Map()} todos={[]} importedEvents={[ev]} />);
    const outline = screen.getByTestId('doodle-block-outline');
    expect(outline).toHaveAttribute('aria-hidden', 'true');
    expect(outline.getAttribute('data-handdrawn')).toBe('sketch');
    expect(screen.getByTestId('calendar-block-fill').style.borderRadius).not.toBe('');
    // A past event reads as logged: the same crayon grain Plan uses, not the done hatch.
    expect(screen.getByTestId('timeline-logged-grain')).toBeInTheDocument();
    expect(screen.getByText('Standup')).toBeInTheDocument();
  });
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
