import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth } = vi.hoisted(() => ({
  auth: { user: { id: 'demo-user-000' } as { id: string } | null, isDemo: true, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => { throw new Error('demo mode must not touch Supabase'); }, functions: { invoke: vi.fn() } },
}));

import { StickyNotesView } from '@/components/views/StickyNotesView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { noteTiltFor } from '@/lib/noteTilt';
import { useStickyNotes } from '@/hooks/useStickyNotes';
import { renderHook } from '@testing-library/react';
import { categoriesKey } from '@/lib/noteCategories';

const BOXY = /\b(border|rounded-full|rounded-2xl|glass-\w+|bg-(?!transparent)\S+|shadow\S*|ring-\d\S*)\b/;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  auth.user = { id: 'demo-user-000' };
  auth.isDemo = true;
});

const renderNotes = () => render(<LanguageProvider><StickyNotesView /></LanguageProvider>);

describe('the public demo has sample notes', () => {
  it('seeds synthetic notes in both default categories when nothing is stored', () => {
    const { result } = renderHook(() => useStickyNotes());
    const cats = new Set(result.current.notes.map(n => n.category));
    expect(cats).toEqual(new Set(['free-time', 'reminder']));
    const lines = result.current.notes.flatMap(n => n.items);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    expect(lines.length).toBeLessThanOrEqual(8);
  });

  it('shows them, not the empty state, on first open', () => {
    renderNotes();
    expect(screen.queryByTestId('notes-empty')).toBeNull();
    expect(screen.getAllByTestId('note-card').length).toBeGreaterThan(0);
  });

  it('does not store the samples (they must never migrate into a real account)', () => {
    renderNotes();
    expect(localStorage.getItem('sticky-notes-v2')).toBeNull();
  });
});

describe('Notes lie on a plain paper slip (owner override, dark mode)', () => {
  it('a note is one flat slip of the surface token: no tilt, tape or washi, and no dot grid on the Notes page', () => {
    const { container } = renderNotes();
    for (const card of screen.getAllByTestId('note-card')) {
      expect(card.className).toContain('bg-[hsl(var(--surface-contrast))]');
      expect(card.className).not.toMatch(/rotate|before:|border-dashed/);
      expect(card.className).not.toContain('note-paper');
      expect(card.style.transform).toBe('');
      expect(card.querySelector('[data-testid="recap-washi"]')).toBeNull();
    }
    expect(container.querySelector('.recap-paper')).toBeNull();
    // The owner wants the dot grid on Recap only.
    expect(readFileSync('src/components/views/StickyNotesView.tsx', 'utf8')).not.toContain('recap-paper');
  });

  it('the tilt helper stays stable and never flat (still used elsewhere)', () => {
    expect(noteTiltFor('a')).toBe(noteTiltFor('a'));
    expect(noteTiltFor('a')).not.toBe(0);
  });

  it('the Recap pane is still dot-grid paper in the dot-grid token (no hex)', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const block = /\.recap-paper \{([^}]*)\}/.exec(css)![1];
    expect(block).toContain('radial-gradient');
    expect(block).toContain('hsl(var(--dot-grid))');
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(css).not.toContain('.note-paper');
  });
});

describe('the category bar is handwritten slashed words', () => {
  it('has no box, pill background or border on the row or its tabs', () => {
    renderNotes();
    const row = screen.getByTestId('category-chip-row');
    expect(row.className).not.toMatch(BOXY);
    const chips = screen.getAllByTestId('category-chip');
    expect(chips).toHaveLength(2);
    for (const chip of chips) expect(chip.className).not.toMatch(BOXY);
    const add = screen.getByRole('button', { name: 'New category' });
    expect(add.className).not.toMatch(/border|dashed|rounded-full/);
    expect(within(add).queryByTestId('doodle-underline')).toBeNull();
  });

  it('is the slashed words: the active tab in ink, the others muted, a faint slash between, no underline (owner, 2026-12-30)', () => {
    renderNotes();
    const row = screen.getByTestId('category-chip-row');
    const [first, second] = screen.getAllByTestId('category-chip');
    expect(within(row).queryAllByTestId('doodle-underline')).toHaveLength(0);
    expect(within(row).getAllByTestId('category-slash')).toHaveLength(1);
    expect(within(row).getByTestId('category-slash')).toHaveAttribute('aria-hidden');
    expect(first.className).toContain('text-foreground');
    expect(second.className).toContain('text-muted-foreground');
    fireEvent.click(within(second).getByRole('button', { name: 'Reminders' }));
    const [a, b] = screen.getAllByTestId('category-chip');
    expect(a.className).toContain('text-muted-foreground');
    expect(b.className).toContain('text-foreground');
    expect(within(row).queryAllByTestId('doodle-underline')).toHaveLength(0);
  });
});
