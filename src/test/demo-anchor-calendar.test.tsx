import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/views/CalendarView';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'other' }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/hooks/useImportedEvents', () => ({
  useImportedEvents: () => ({
    events: [], batches: [], loading: false,
    importICS: vi.fn(), addManualEvent: vi.fn(), updateEvent: vi.fn(),
    deleteBatch: vi.fn(), deleteSelected: vi.fn(), searchEvents: vi.fn(),
  }),
}));
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));

const baseProps = { dayRecords: new Map(), getMomentsForDate: () => [], todos: [], initialDate: new Date(2026, 3, 8) };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  // The real date is in December; the demo's data day is 8 April.
  vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
  localStorage.clear();
  localStorage.setItem('calendar-default-view', 'year');
});
afterEach(() => vi.useRealTimers());

describe('Calendar Year view in the public demo', () => {
  it('marks the demo month as "today", not the real current month', () => {
    render(<CalendarView {...baseProps} />);
    const april = screen.getByRole('button', { name: /^April/ });
    const december = screen.getByRole('button', { name: /^December/ });
    expect(april.className).toContain('text-primary');
    expect(december.className).not.toContain('text-primary');
  });
});
