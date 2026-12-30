import { existsSync, readFileSync } from 'node:fs';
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

import { MobileNavChrome } from '@/components/MobileNavChrome';
import { SHEET_KEYS_BY_TAB, sheetGroups } from '@/components/navConfig';
import { StickyNotesView } from '@/components/views/StickyNotesView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { categoriesKey } from '@/lib/noteCategories';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  localStorage.setItem('sticky-notes-v2', '[]'); // no demo sample notes, so no Unsorted chip
  auth.user = { id: 'demo-user-000' };
});

describe('Notes is a standalone sheet (the Links hub is gone)', () => {
  it('nav config maps the notes opener to the notes sheet only, and Notes has no nav row (the Day sticky opens it)', () => {
    expect(SHEET_KEYS_BY_TAB.notes).toEqual(['notes']);
    const labels = sheetGroups.flatMap((g) => g.items).map((i) => i.shortLabel);
    expect(labels).toEqual([]);
    expect(labels).not.toContain('Library');
    expect(JSON.stringify(sheetGroups)).not.toMatch(/links?\b/i);
  });

  it('the phone drawer has no Links row, no Library label and no Deadlines / Habits rows', () => {
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></LanguageProvider>);
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).queryByText(/^Links$/)).toBeNull();
    expect(within(drawer).queryByText(/^Library$/)).toBeNull();
    expect(within(drawer).queryByText(/^Notes$/)).toBeNull();
    expect(within(drawer).queryByText(/^Deadlines$/)).toBeNull();
    expect(within(drawer).queryByText(/^Habits$/)).toBeNull();
  });

  it('Deadlines and Habits are reached inside the Upcoming sheet (its switcher), and Day stays lit while they are open', () => {
    expect(SHEET_KEYS_BY_TAB.dues).toEqual(['dues', 'habits']);
    const shell = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(shell).toMatch(/label: lang === 'zh' \? '截止' : 'Deadlines'/);
    expect(shell).toMatch(/label: lang === 'zh' \? '习惯' : 'Habits'/);
    expect(shell).toMatch(/titleSlot=\{upcomingSwitcher\}/);
  });

  it('the app shell no longer wires a Links sheet or its Notes | Links switcher', () => {
    const shell = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(shell).not.toMatch(/LinksView|linkup|'links'/);
    expect(existsSync('src/components/views/LinksView.tsx')).toBe(false);
  });
});

describe('Notes category chips fit on one row', () => {
  const renderView = () => render(<LanguageProvider><StickyNotesView /></LanguageProvider>);

  it('chips never wrap their own text or shrink below their content, and long names truncate', () => {
    localStorage.setItem(categoriesKey('demo-user-000'), JSON.stringify([
      { id: 'a', name: "When I'm Free", colorIndex: 0 },
      { id: 'b', name: 'Reminders', colorIndex: 1 },
      { id: 'c', name: 'An extremely long category name that must not stretch the row', colorIndex: 2 },
    ]));
    renderView();
    const chips = screen.getAllByTestId('category-chip');
    expect(chips).toHaveLength(3);
    for (const chip of chips) {
      expect(chip.className).toContain('whitespace-nowrap');
      expect(chip.className).toContain('shrink-0');
      expect(chip.className).toContain('max-w-full');
      expect(chip.className).toContain('px-1.5');
    }
    const longName = screen.getByRole('button', { name: /An extremely long/ });
    expect(longName.className).toContain('truncate');
    expect(longName.className).toContain('max-w-[11rem]');
    expect(longName).toHaveAttribute('title', expect.stringContaining('An extremely long'));
  });

  it('only the selected chip carries a quiet options menu (no always-visible x or dot), and tapping its name renames it', () => {
    renderView();
    const [first, second] = screen.getAllByTestId('category-chip');
    expect(within(first).getByRole('button', { name: 'Category options' })).toBeInTheDocument();
    expect(within(second).queryByRole('button', { name: 'Category options' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete category' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rename category' })).toBeNull();
    fireEvent.click(within(first).getByRole('button', { name: "When I'm Free" }));
    expect(screen.getByRole('textbox', { name: 'Rename category' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Rename category' }), { key: 'Escape' });
    // Selecting another chip moves the menu with it.
    fireEvent.click(within(second).getByRole('button', { name: 'Reminders' }));
    const [again, selected] = screen.getAllByTestId('category-chip');
    expect(within(again).queryByRole('button', { name: 'Category options' })).toBeNull();
    expect(within(selected).getByRole('button', { name: 'Category options' })).toBeInTheDocument();
  });

  it('the chip row keeps wrapping as a fallback with a tight gap', () => {
    renderView();
    const row = screen.getByTestId('category-chip-row');
    expect(row.className).toContain('flex-wrap');
    // gap-x-1 + the slash's own padding: the same spacing as SlashedTabs.
    expect(row.className).toContain('gap-x-1');
  });
});
