import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanguageProvider } from '@/hooks/useLanguage';
import { DeadlineRow } from '@/components/views/dues/DeadlineRow';
import type { DueWithStats } from '@/hooks/useDues';

vi.mock('@/hooks/useAnchoredNow', () => ({ useAnchoredNow: () => new Date(2026, 3, 8, 12, 0) })); // Wed Apr 8, noon

const due = (over: Partial<DueWithStats> = {}) => ({
  id: 'd1', title: 'Return library books to the branch on the far side of town', due_date: '2026-04-07', steps: [], ...over,
}) as unknown as DueWithStats;

beforeEach(() => { localStorage.clear(); localStorage.setItem('app-language', 'en'); });
afterEach(cleanup);

// PM audit #13: Upcoming rows look like Plan task rows.
describe('DeadlineRow', () => {
  it('is a Plan-shaped row: round ring on the left, wrapping title, one muted meta line, no card or emoji disc', () => {
    render(<LanguageProvider><DeadlineRow due={due()} expanded={false} onToggleExpand={() => {}} onComplete={() => {}} /></LanguageProvider>);
    const row = screen.getByTestId('deadline-row');
    const ring = row.querySelector('[data-testid="doodle-checkbox"]')!;
    expect(ring.getAttribute('data-round')).toBe('true');
    // The ring comes first in the row, before the title.
    const title = screen.getByText(/Return library books/);
    expect(ring.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.innerHTML).not.toMatch(/truncate|bg-card|rounded-\[18px\]/);
    expect(row.querySelector('[data-testid="doodle-emoji"]')).toBeNull();
    expect(screen.getByTestId('deadline-row-meta')).toHaveTextContent(/^yesterday$/);
    expect(screen.getByTestId('deadline-row-meta').className).toContain('text-muted-foreground');
    expect(row.textContent).not.toMatch(/ago|left/);
  });

  it('keeps complete and open-details behaviour', () => {
    const onComplete = vi.fn();
    const onToggleExpand = vi.fn();
    render(<LanguageProvider><DeadlineRow due={due({ title: 'Rent' })} expanded={false} onToggleExpand={onToggleExpand} onComplete={onComplete} /></LanguageProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Complete “Rent”' }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(onToggleExpand).toHaveBeenCalledTimes(1);
  });

  it('a done row drops the date (the ring says done) and keeps the steps count', () => {
    render(<LanguageProvider><DeadlineRow completed due={due({ title: 'Rent', steps: [{ is_completed: true }, { is_completed: false }] as never })} expanded={false} onToggleExpand={() => {}} onComplete={() => {}} /></LanguageProvider>);
    expect(screen.getByTestId('deadline-row-meta')).toHaveTextContent(/^1\/2$/);
    expect(screen.getByRole('button', { name: 'Mark “Rent” not done' })).toBeInTheDocument();
  });
});
