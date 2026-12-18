import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, calls } = vi.hoisted(() => ({
  auth: { user: { id: 'demo-user-000' } as { id: string } | null, isDemo: true, authReady: true },
  calls: [] as { table: string; columns: string; limit?: number }[],
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/integrations/supabase/client', () => {
  // A tiny chainable stand-in that records what each query asks for.
  const rows: Record<string, unknown[]> = {
    sticky_notes: [{ id: 'n1', category: 'reminder', title: 'Groceries' }],
    sticky_note_items: [
      { id: 'i1', text: 'Milk', done: false },
      { id: 'i2', text: 'Eggs', done: true },
      { id: 'i3', text: 'Bread', done: false },
      { id: 'i4', text: 'Tea', done: false },
      { id: 'i5', text: 'Rice', done: false },
    ],
  };
  const from = (table: string) => {
    const call: { table: string; columns: string; limit?: number } = { table, columns: '' };
    calls.push(call);
    const q = {
      select: (columns: string) => { call.columns = columns; return q; },
      eq: () => q,
      order: () => q,
      limit: (n: number) => { call.limit = n; return q; },
      then: (resolve: (v: { data: unknown[]; error: null }) => void) => resolve({ data: rows[table], error: null }),
    };
    return q;
  };
  return { supabase: { from, functions: { invoke: vi.fn() } } };
});

import { PlanStickyNote } from '@/components/views/PlanStickyNote';
import { MobileNavChrome } from '@/components/MobileNavChrome';
import { phoneNavItems, sheetGroups, tabForSheet } from '@/components/navConfig';
import { StickyNotesView } from '@/components/views/StickyNotesView';
import { LanguageProvider } from '@/hooks/useLanguage';

const renderSticky = (onOpen = vi.fn()) => {
  render(<LanguageProvider><PlanStickyNote onOpen={onOpen} /></LanguageProvider>);
  return onOpen;
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  auth.user = { id: 'demo-user-000' };
  auth.isDemo = true;
  calls.length = 0;
});

describe('Notes live as a small sticky note on Day', () => {
  it('shows the top note: its title and its first lines, with a "more" count instead of cutting text', async () => {
    renderSticky();
    const sticky = await screen.findByTestId('day-sticky-note');
    // The demo's first sample note.
    expect(within(sticky).getByText('Weekend')).toBeInTheDocument();
    expect(within(sticky).getByText('Sunset walk by the river')).toBeInTheDocument();
    expect(within(sticky).getByText('Try the new ramen place')).toBeInTheDocument();
    expect(sticky.className).not.toMatch(/\btruncate\b|line-clamp/);
    expect(within(sticky).getByText('all notes')).toBeInTheDocument();
  });

  it('is hand-made paper: tilted, taped, note tone; never a grey box or glass', async () => {
    renderSticky();
    const sticky = await screen.findByTestId('day-sticky-note');
    expect(sticky.className).toMatch(/-?rotate-/);
    expect(sticky.className).toContain('note-tone');
    expect(sticky.className).toContain('motion-reduce:rotate-0');
    expect(sticky.className).not.toMatch(/glass|bg-muted|bg-secondary|uppercase/);
    expect(within(sticky).getByTestId('day-sticky-tape')).toBeInTheDocument();
  });

  it('an empty notebook shows one quiet "write a note" line', async () => {
    localStorage.setItem('sticky-notes-v2', '[]');
    renderSticky();
    const sticky = await screen.findByTestId('day-sticky-note');
    expect(within(sticky).getByText('write a note')).toBeInTheDocument();
    expect(within(sticky).queryByText('all notes')).toBeNull();
  });

  it('tapping it opens Notes on the note\'s own tab (empty: the default tab)', async () => {
    const onOpen = renderSticky();
    fireEvent.click(await screen.findByRole('button', { name: /^Notes/ }));
    expect(onOpen).toHaveBeenCalledWith('free-time');

    localStorage.setItem('sticky-notes-v2', '[]');
    const onOpenEmpty = vi.fn();
    render(<LanguageProvider><PlanStickyNote onOpen={onOpenEmpty} /></LanguageProvider>);
    const empties = await screen.findAllByTestId('day-sticky-note');
    fireEvent.click(empties[empties.length - 1]);
    expect(onOpenEmpty).toHaveBeenCalledWith(undefined);
  });

  it('signed in, it reads one note and only its text lines: named columns, limit 1, never select(*) or images/links', async () => {
    auth.isDemo = false;
    auth.user = { id: 'u1' };
    renderSticky();
    const sticky = await screen.findByTestId('day-sticky-note');
    await waitFor(() => expect(within(sticky).getByText('Groceries')).toBeInTheDocument());
    expect(within(sticky).getByText('Milk')).toBeInTheDocument();
    expect(within(sticky).getByText('+2 more')).toBeInTheDocument();
    const notesCall = calls.find((c) => c.table === 'sticky_notes')!;
    const itemsCall = calls.find((c) => c.table === 'sticky_note_items')!;
    expect(notesCall.limit).toBe(1);
    for (const c of [notesCall, itemsCall]) {
      expect(c.columns).not.toContain('*');
      expect(c.columns).not.toMatch(/images|links/);
    }
  });
});

describe('Notes has no nav row of its own any more', () => {
  it('the drawer and sidebar list Day / Calendar / Map only (Me in the footer)', () => {
    expect(sheetGroups.flatMap((g) => g.items).map((i) => i.id)).not.toContain('notes');
    const { places, me } = phoneNavItems((k) => k, 'en');
    expect(places.map((p) => p.id)).toEqual(['today', 'calendar', 'map']);
    expect(me.id).toBe('profile');
  });

  it('while Notes is open, Day stays lit (it is reached from Day)', () => {
    expect(tabForSheet('notes')).toBe('today');
  });

  it('the phone drawer has no Notes line', () => {
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></LanguageProvider>);
    expect(within(screen.getByRole('dialog')).queryByText(/^Notes$/)).toBeNull();
  });

  it('the app shell mounts the sticky on Plan and opens Notes on the tab it names', () => {
    const shell = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(shell).toMatch(/onOpenNotes=\{/);
    expect(shell).toMatch(/<StickyNotesView initialCategory=\{notesCategory\}/);
  });
});

describe('Notes opens on the tab the sticky asked for', () => {
  it('initialCategory picks that tab', () => {
    render(<LanguageProvider><StickyNotesView initialCategory="reminder" /></LanguageProvider>);
    // The demo's "This week" note lives under Reminder; "Weekend" (free-time) does not show.
    expect(screen.getByText('This week')).toBeInTheDocument();
    expect(screen.queryByText('Weekend')).toBeNull();
  });
});
