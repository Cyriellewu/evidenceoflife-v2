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

describe('Notes page polish', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('sticky-notes-v2', '[]');
    auth.user = { id: 'demo-user-000' };
    auth.isDemo = true;
    render(<LanguageProvider><StickyNotesView /></LanguageProvider>);
    const title = screen.getByRole('textbox', { name: /^New note in/ });
    fireEvent.change(title, { target: { value: 'Trip' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    const field = screen.getByPlaceholderText(/add item/i);
    fireEvent.change(field, { target: { value: 'Passport' } });
    fireEvent.keyDown(field, { key: 'Enter' });
  });

  it('draws the same hand-inked ring checkbox as Plan, and the toggle reports its state', () => {
    const box = screen.getByTestId('doodle-checkbox');
    expect(box).toHaveAttribute('data-round', 'true');
    const toggle = screen.getByRole('button', { name: 'Toggle item' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Toggle item' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('doodle-checkbox')).toHaveAttribute('data-round', 'true');
  });

  it('the composer dock is not a filled band: no background colour, same column as the notes', () => {
    const dock = screen.getByTestId('notes-composer-dock');
    expect(dock.className).not.toMatch(/(^|\s)bg-background(\s|$)/);
    const column = dock.parentElement!;
    expect(column.className).toMatch(/max-w-\[\d+px\]/);
    expect(column.contains(screen.getByTestId('category-chip-row'))).toBe(true);
    expect(dock.className).not.toMatch(/max-w-/);
  });

  it('the page title stands alone: no subtitle under it', () => {
    expect(screen.queryByText('Small lists, images, and things to remember.')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
  });

  it('the new-category + sits in the tab row, attached to the last tab', () => {
    const plus = screen.getByRole('button', { name: 'New category' });
    const chips = screen.getAllByTestId('category-chip');
    expect(plus.parentElement!.contains(chips[chips.length - 1])).toBe(true);
  });

  it('the note header has one quiet options menu instead of always-visible move and delete buttons', async () => {
    expect(screen.queryByRole('button', { name: 'Delete note' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move to…' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Note options' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: /^Move to… / })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete note' })).toBeInTheDocument();
  });

  it('a note can be reordered from the menu (keyboard and touch), not only by its grip', async () => {
    const title = screen.getByRole('textbox', { name: /^New note in/ });
    fireEvent.change(title, { target: { value: 'Second' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    const triggers = screen.getAllByRole('button', { name: 'Note options' });
    fireEvent.keyDown(triggers[0], { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Move down' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Move up' })).toBeNull();
  });

  it('the selected tab hides delete in a menu and carries no colour dot', async () => {
    const chip = screen.getAllByTestId('category-chip')[0];
    expect(within(chip).queryByRole('button', { name: 'Delete category' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change colour' })).toBeNull();
    fireEvent.keyDown(within(chip).getByRole('button', { name: 'Category options' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Delete category' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Rename category' })).toBeInTheDocument();
  });

  it('the two add lines say what they add: the list row names its list, the composer makes a new note', () => {
    expect(screen.getByPlaceholderText('Add item to Trip…')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^New note in/ })).toBeInTheDocument();
  });

  it('a note lies on a notebook leaf: a paper slip with one thin margin line on the left', () => {
    const card = screen.getByTestId('note-card');
    expect(card.className).toContain('bg-[hsl(var(--surface-contrast))]');
    expect(card).toHaveAttribute('data-paper', 'margin-line');
    // One 1px vertical line, in the accent (visible on the dark paper), within a 16px gutter.
    expect(card.className).toContain('bg-[linear-gradient(to_right,transparent_12px,hsl(var(--primary)/0.55)_12px,hsl(var(--primary)/0.55)_13px,transparent_13px)]');
    expect(card.className).toMatch(/\bpx-4\b/);
  });
});
