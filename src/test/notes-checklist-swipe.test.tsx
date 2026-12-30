import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { SwipeToDeleteRow, SWIPE_DELETE_PX } from '@/components/views/notes/SwipeToDeleteRow';
import { Toaster } from '@/components/ui/toaster';
import { LanguageProvider } from '@/hooks/useLanguage';

// jsdom has no PointerEvent: give it one that carries coordinates.
if (typeof window.PointerEvent === 'undefined') {
  class PE extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'touch';
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PE;
}

// Radix context menu positions itself with DOMRect.fromRect, which jsdom lacks.
if (typeof globalThis.DOMRect === 'undefined') {
  (globalThis as unknown as { DOMRect: unknown }).DOMRect = {
    fromRect: (r: DOMRectInit = {}) => {
      const x = r.x ?? 0, y = r.y ?? 0, width = r.width ?? 0, height = r.height ?? 0;
      return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) };
    },
  };
}

function drag(el: Element, dx: number, dy = 0) {
  fireEvent.pointerDown(el, { clientX: 300, clientY: 100, pointerId: 1, pointerType: 'touch' });
  fireEvent.pointerMove(el, { clientX: 300 + dx / 2, clientY: 100 + dy / 2, pointerId: 1, pointerType: 'touch' });
  fireEvent.pointerMove(el, { clientX: 300 + dx, clientY: 100 + dy, pointerId: 1, pointerType: 'touch' });
  fireEvent.pointerUp(el, { clientX: 300 + dx, clientY: 100 + dy, pointerId: 1, pointerType: 'touch' });
}

describe('SwipeToDeleteRow', () => {
  it('a left swipe only reveals Delete; tapping Delete deletes', () => {
    const onDelete = vi.fn();
    render(<SwipeToDeleteRow onDelete={onDelete}><span>row</span></SwipeToDeleteRow>);
    drag(screen.getByText('row'), -(SWIPE_DELETE_PX + 20));
    // Owner: swiping must not delete by itself.
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId('swipe-row')).toHaveAttribute('data-swipe-open', 'true');
    fireEvent.click(screen.getByTestId('swipe-delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('an open row closes on a tap on the row, a tap elsewhere, or a swipe back right', () => {
    const onDelete = vi.fn();
    render(<div><SwipeToDeleteRow onDelete={onDelete}><span>row</span></SwipeToDeleteRow><p>outside</p></div>);
    const row = screen.getByText('row');
    drag(row, -(SWIPE_DELETE_PX + 20));
    fireEvent.pointerDown(row, { clientX: 200, clientY: 100, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerUp(row, { clientX: 200, clientY: 100, pointerId: 2, pointerType: 'touch' });
    expect(screen.getByTestId('swipe-row')).not.toHaveAttribute('data-swipe-open');
    drag(row, -(SWIPE_DELETE_PX + 20));
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(screen.getByTestId('swipe-row')).not.toHaveAttribute('data-swipe-open');
    drag(row, -(SWIPE_DELETE_PX + 20));
    drag(row, 150);
    expect(screen.getByTestId('swipe-row')).not.toHaveAttribute('data-swipe-open');
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('snaps back on a short swipe', () => {
    const onDelete = vi.fn();
    render(<SwipeToDeleteRow onDelete={onDelete}><span>row</span></SwipeToDeleteRow>);
    drag(screen.getByText('row'), -(SWIPE_DELETE_PX - 40));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('row').parentElement).not.toHaveStyle({ transform: 'translateX(-40px)' });
  });

  it('ignores rightward and vertical drags', () => {
    const onDelete = vi.fn();
    render(<SwipeToDeleteRow onDelete={onDelete}><span>row</span></SwipeToDeleteRow>);
    drag(screen.getByText('row'), 200);
    drag(screen.getByText('row'), -200, 400);
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('Notes checklist rows', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('sticky-notes-v2', '[]'); // blank slate: no demo sample notes
    auth.user = { id: 'demo-user-000' };
    auth.isDemo = true;
  });

  function setup() {
    render(<LanguageProvider><StickyNotesView /><Toaster /></LanguageProvider>);
    const title = screen.getByRole('textbox', { name: /^New note in/ });
    fireEvent.change(title, { target: { value: 'Trip' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    for (const text of ['Passport', 'Charger']) {
      const field = screen.getByPlaceholderText(/add item/i);
      fireEvent.change(field, { target: { value: text } });
      fireEvent.keyDown(field, { key: 'Enter' });
    }
  }

  it('draws a doodle checkbox per item, with no x or chevron in the resting row', () => {
    setup();
    expect(screen.getAllByTestId('doodle-checkbox')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Delete item' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Links & images' })).toBeNull();
  });

  it('ticks an item and deletes another by swiping left then tapping Delete, with Undo', async () => {
    setup();
    fireEvent.click(screen.getAllByRole('button', { name: 'Toggle item' })[0]);
    expect(screen.getAllByTestId('doodle-checkbox').some(c => c.getAttribute('data-checked') === 'true')).toBe(true);

    drag(screen.getByRole('button', { name: 'Charger' }), -(SWIPE_DELETE_PX + 30));
    expect(screen.getByRole('button', { name: 'Charger' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Charger' })).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Charger' })).toBeInTheDocument();
  });

  it('keeps delete and links reachable from the row menu and keyboard', async () => {
    setup();
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Passport' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Add link or image' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete item' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Passport' })).toBeNull());

    fireEvent.keyDown(screen.getByRole('button', { name: 'Charger' }), { key: 'Backspace' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Charger' })).toBeNull());
  });
});
