import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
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
import { useNoteCategories } from '@/hooks/useNoteCategories';
import { useStickyNotes } from '@/hooks/useStickyNotes';
import { placeLink, useLinks, type LinkGroup } from '@/hooks/useLinks';
import { LanguageProvider } from '@/hooks/useLanguage';
import {
  UNSORTED_ID,
  addCategory,
  categoriesKey,
  cycleCategoryColor,
  effectiveCategory,
  fallbackCategoryId,
  loadCategories,
  removeCategory,
  renameCategory,
} from '@/lib/noteCategories';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  localStorage.setItem('sticky-notes-v2', '[]'); // a stored empty list: no sample notes
  auth.user = { id: 'demo-user-000' };
  auth.isDemo = true;
});

describe('note category helpers', () => {
  const list = [{ id: 'a', name: 'A', colorIndex: 0 }, { id: 'b', name: 'B', colorIndex: 1 }];

  it('creates, renames and deletes without mutating', () => {
    const added = addCategory(list, 'c', '  Books ');
    expect(added.map(c => c.name)).toEqual(['A', 'B', 'Books']);
    expect(renameCategory(added, 'c', 'Reads').find(c => c.id === 'c')?.name).toBe('Reads');
    expect(removeCategory(added, 'a').map(c => c.id)).toEqual(['b', 'c']);
    expect(list).toHaveLength(2);
  });

  it('ignores blank names and duplicate ids', () => {
    expect(addCategory(list, 'c', '   ')).toBe(list);
    expect(addCategory(list, 'a', 'Again')).toBe(list);
    expect(renameCategory(list, 'a', ' ')).toBe(list);
  });

  it('cycles colours within the palette', () => {
    const wrapped = cycleCategoryColor([{ id: 'a', name: 'A', colorIndex: 5 }], 'a');
    expect(wrapped[0].colorIndex).toBe(0);
  });

  it('sends orphans and an empty list to Unsorted', () => {
    expect(effectiveCategory('a', list)).toBe('a');
    expect(effectiveCategory('gone', list)).toBe(UNSORTED_ID);
    expect(effectiveCategory('a', [])).toBe(UNSORTED_ID);
    expect(fallbackCategoryId(list, 'a')).toBe('b');
    expect(fallbackCategoryId([list[0]], 'a')).toBe(UNSORTED_ID);
  });

  it('loads defaults, respects a stored empty list, and falls back to the shared key', () => {
    expect(loadCategories('u1').map(c => c.id)).toEqual(['free-time', 'reminder']);
    localStorage.setItem('sticky-tabs-v1', JSON.stringify([{ id: 'x', name: 'X', colorIndex: 2 }]));
    expect(loadCategories('u1').map(c => c.id)).toEqual(['x']);
    localStorage.setItem(categoriesKey('u1'), '[]');
    expect(loadCategories('u1')).toEqual([]);
    localStorage.setItem(categoriesKey('u2'), 'not json');
    expect(loadCategories('u2').map(c => c.id)).toEqual(['x']);
  });
});

describe('useNoteCategories (demo mode)', () => {
  it('persists create / rename / delete / reorder under the user key and reloads them', () => {
    const first = renderHook(() => useNoteCategories());
    act(() => first.result.current.add('c1', 'Books'));
    act(() => first.result.current.rename('c1', 'Reading'));
    act(() => first.result.current.move(2, 0));
    expect(first.result.current.categories.map(c => c.name)).toEqual(['Reading', "When I'm Free", 'Reminders']);
    act(() => first.result.current.remove('reminder'));
    first.unmount();

    expect(localStorage.getItem(categoriesKey('demo-user-000'))).toContain('Reading');
    const second = renderHook(() => useNoteCategories());
    expect(second.result.current.categories.map(c => c.id)).toEqual(['c1', 'free-time']);
  });

  it('keeps users apart and survives an empty list', () => {
    const demo = renderHook(() => useNoteCategories());
    act(() => demo.result.current.remove('free-time'));
    act(() => demo.result.current.remove('reminder'));
    expect(demo.result.current.categories).toEqual([]);
    demo.unmount();

    auth.user = { id: 'someone-else' };
    const other = renderHook(() => useNoteCategories());
    expect(other.result.current.categories.map(c => c.id)).toEqual(['free-time', 'reminder']);
  });
});

describe('useStickyNotes ordering and category (demo mode)', () => {
  async function seed() {
    const hook = renderHook(() => useStickyNotes());
    await act(async () => {
      await hook.result.current.addNote('First', 'reminder');
    });
    await act(async () => {
      await hook.result.current.addNote('Second', 'reminder');
    });
    await act(async () => {
      await hook.result.current.addNote('Third', 'free-time');
    });
    return hook;
  }
  const titles = (h: Awaited<ReturnType<typeof seed>>) => h.result.current.notes.map(n => `${n.title}:${n.category}`);

  it('reorders within a category and persists it across a remount', async () => {
    const hook = await seed();
    expect(titles(hook)).toEqual(['Third:free-time', 'Second:reminder', 'First:reminder']);
    const [, second, first] = hook.result.current.notes;
    act(() => hook.result.current.moveNote(first.id, 'reminder', { before: second.id }));
    expect(titles(hook)).toEqual(['Third:free-time', 'First:reminder', 'Second:reminder']);
    hook.unmount();

    const again = renderHook(() => useStickyNotes());
    expect(again.result.current.notes.map(n => n.title)).toEqual(['Third', 'First', 'Second']);
  });

  it('moves a note to another category and persists it', async () => {
    const hook = await seed();
    const second = hook.result.current.notes.find(n => n.title === 'Second')!;
    act(() => hook.result.current.moveNote(second.id, 'free-time', null));
    expect(titles(hook)).toEqual(['Third:free-time', 'Second:free-time', 'First:reminder']);
    hook.unmount();

    const again = renderHook(() => useStickyNotes());
    expect(again.result.current.notes.find(n => n.title === 'Second')?.category).toBe('free-time');
  });

  it('reassigns every note of a deleted category', async () => {
    const hook = await seed();
    await act(async () => { await hook.result.current.reassignCategory('reminder', UNSORTED_ID); });
    expect(hook.result.current.notes.filter(n => n.category === UNSORTED_ID)).toHaveLength(2);
    expect(hook.result.current.notes.some(n => n.category === 'reminder')).toBe(false);
  });
});

describe('links ordering (demo mode)', () => {
  const link = (id: string) => ({ id, url: `https://${id}.test`, title: id });
  const section = (id: string, ids: string[]) => ({ id, title: id, links: ids.map(link), photos: [], collapsed: false, createdAt: '' });
  const groups: LinkGroup[] = [
    { id: 'g1', title: 'G1', collapsed: false, createdAt: '', sections: [section('s1', ['a', 'b', 'c']), section('s2', ['x'])] },
    { id: 'g2', title: 'G2', collapsed: true, createdAt: '', sections: [section('s3', [])] },
  ];
  const ids = (gs: LinkGroup[]) => gs.map(g => g.sections.map(s => s.links.map(l => l.id).join('')).join('|')).join(' / ');

  it('reorders within a section', () => {
    expect(ids(placeLink(groups, 'a', 's1', 2))).toBe('bca|x / ');
    expect(ids(placeLink(groups, 'c', 's1', 0))).toBe('cab|x / ');
    expect(placeLink(groups, 'b', 's1', 1)).toBe(groups);
  });

  it('moves between sections and collections, and opens the target collection', () => {
    expect(ids(placeLink(groups, 'a', 's2', 0))).toBe('bc|ax / ');
    const moved = placeLink(groups, 'b', 's3', Infinity);
    expect(ids(moved)).toBe('ac|x / b');
    expect(moved[1].collapsed).toBe(false);
    expect(groups[1].collapsed).toBe(true);
  });

  it('ignores unknown ids', () => {
    expect(placeLink(groups, 'nope', 's1', 0)).toBe(groups);
    expect(placeLink(groups, 'a', 'nope', 0)).toBe(groups);
  });

  it('persists order and collection in demo mode across a remount', async () => {
    const first = renderHook(() => useLinks());
    await waitFor(() => expect(first.result.current.groups).toEqual([]));
    let groupId = '';
    let sectionId = '';
    act(() => {
      const g = first.result.current.addGroup('Reading');
      groupId = g.id;
      sectionId = g.sections[0].id;
    });
    const added: string[] = [];
    for (const title of ['one', 'two', 'three']) {
      act(() => { added.push(first.result.current.addLink(groupId, sectionId, { url: `https://${title}.test`, title }).id); });
    }
    let otherSection = '';
    act(() => { otherSection = first.result.current.addSection(groupId, 'Later').id; });
    act(() => first.result.current.moveLink(added[2], sectionId, 0));
    act(() => first.result.current.moveLink(added[0], otherSection, Infinity));
    first.unmount();

    const second = renderHook(() => useLinks());
    await waitFor(() => expect(second.result.current.groups).toHaveLength(1));
    const [g] = second.result.current.groups;
    expect(g.sections[0].links.map(l => l.title)).toEqual(['three', 'two']);
    expect(g.sections[1].links.map(l => l.title)).toEqual(['one']);
  });
});

describe('StickyNotesView categories', () => {
  const addNote = (placeholder: RegExp, title: string) => {
    const field = screen.getByPlaceholderText(placeholder);
    fireEvent.change(field, { target: { value: title } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };
  const pickMenu = async (trigger: string, item: string | RegExp, index = 0) => {
    fireEvent.keyDown(screen.getAllByRole('button', { name: trigger })[index], { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: item }));
  };
  const renderView = () => render(<LanguageProvider><StickyNotesView /></LanguageProvider>);

  it('creates, renames and deletes a category', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'New category' }));
    const input = screen.getByRole('textbox', { name: 'Rename category' });
    fireEvent.change(input, { target: { value: 'Books' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Books' })).toBeInTheDocument();

    // Tapping the selected chip's name renames it (no separate pencil, so chips stay narrow).
    fireEvent.click(screen.getByRole('button', { name: 'Books' }));
    const again = screen.getByRole('textbox', { name: 'Rename category' });
    fireEvent.change(again, { target: { value: 'Reads' } });
    fireEvent.keyDown(again, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Reads' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Books' })).toBeNull();

    await pickMenu('Category options', 'Delete category');
    expect(screen.queryByRole('button', { name: 'Reads' })).toBeNull();
    expect(screen.getByRole('button', { name: "When I'm Free" })).toBeInTheDocument();
  });

  it('assigns a note to another category from its Move to menu', async () => {
    renderView();
    addNote(/New note in When I'm Free/, 'Movie night');
    expect(await screen.findByRole('button', { name: 'Movie night' })).toBeInTheDocument();

    await pickMenu('Note options', 'Move to… Reminders');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Movie night' })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }));
    expect(await screen.findByRole('button', { name: 'Movie night' })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem('sticky-notes-v2') || '[]');
    expect(stored[0]).toMatchObject({ title: 'Movie night', category: 'reminder' });
  });

  it('category chips reorder through dnd-kit (works on touch), not the HTML5 draggable that iOS ignores', () => {
    renderView();
    const chips = screen.getAllByTestId('category-chip');
    expect(chips.length).toBeGreaterThanOrEqual(2);
    chips.forEach(chip => {
      expect(chip).not.toHaveAttribute('draggable');
      expect(chip).toHaveAttribute('aria-roledescription', 'draggable');
      expect(chip.className).toContain('select-none');
    });
  });

  it('renaming a new category keeps its input enabled (no aria-disabled on the draggable chip)', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'New category' }));
    const rename = await screen.findByRole('textbox', { name: 'Rename category' });
    expect(rename.closest('[aria-disabled="true"]')).toBeNull();
  });

  it('exposes a keyboard-focusable drag handle on each note', async () => {
    renderView();
    addNote(/New note in/, 'Alpha');
    const handle = await screen.findByRole('button', { name: 'Drag to reorder' });
    expect(handle).toHaveAttribute('aria-roledescription', 'sortable');
    handle.focus();
    expect(handle).toHaveFocus();
  });

  it('shows notes under Unsorted, and stays usable, with no categories', async () => {
    localStorage.setItem(categoriesKey('demo-user-000'), '[]');
    localStorage.setItem('sticky-notes-v2', JSON.stringify([
      { id: 'n1', category: 'old-tab', title: 'Stranded', items: [], created_at: '2026-01-01T00:00:00Z' },
    ]));
    renderView();
    const unsorted = screen.getByRole('button', { name: 'Unsorted' });
    expect(unsorted).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Stranded' })).toBeInTheDocument();
    expect(within(unsorted.parentElement!).queryByRole('button', { name: 'Category options' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Note options' }), { key: 'Enter' });
    expect(screen.queryByRole('menuitem', { name: /^Move to…/ })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'New category' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Rename category' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Unsorted' }));
    fireEvent.keyDown(await screen.findByRole('button', { name: 'Note options' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: /^Move to… / })).toBeInTheDocument();
  });

  it('renders the empty state with no notes and no categories', () => {
    localStorage.setItem(categoriesKey('demo-user-000'), '[]');
    renderView();
    expect(screen.getByText('No notes yet — type one below')).toBeInTheDocument();
    // One quiet handwritten line, no big icon.
    expect(screen.getByTestId('notes-empty').querySelector('svg')).toBeNull();
    expect(screen.queryByText(/press Enter to create one/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Unsorted' })).toBeInTheDocument();
  });

  it('moves notes to the next category when their category is deleted', async () => {
    localStorage.setItem('sticky-notes-v2', JSON.stringify([
      { id: 'n1', category: 'free-time', title: 'Keep me', items: [], created_at: '2026-01-01T00:00:00Z' },
    ]));
    renderView();
    expect(screen.getByRole('button', { name: 'Keep me' })).toBeInTheDocument();
    await pickMenu('Category options', 'Delete category');
    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }));
    expect(await screen.findByRole('button', { name: 'Keep me' })).toBeInTheDocument();
  });
});
