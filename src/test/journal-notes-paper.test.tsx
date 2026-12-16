import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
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
import { categoriesKey } from '@/lib/noteCategories';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  localStorage.setItem(categoriesKey('demo-user-000'), JSON.stringify([{ id: 'a', name: 'Home', colorIndex: 0 }]));
  localStorage.setItem('sticky-notes-v2', JSON.stringify([
    { id: 'n1', category: 'a', title: 'Groceries', items: [{ id: 'i1', text: 'Eggs', done: false }], created_at: '2026-04-08T00:00:00.000Z' },
    { id: 'n2', category: 'a', title: 'Ideas', items: [], created_at: '2026-04-08T00:00:00.000Z' },
  ]));
});

describe('Notes look like paper pinned on a board', () => {
  it('each note is paper with a slight tilt and a strip of washi tape', () => {
    render(<LanguageProvider><StickyNotesView /></LanguageProvider>);
    const cards = screen.getAllByTestId('note-card');
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.className).toContain('note-paper');
      const m = /rotate\((-?[\d.]+)deg\)/.exec(card.style.transform);
      expect(m).not.toBeNull();
      const deg = Number(m![1]);
      expect(Math.abs(deg)).toBeGreaterThan(0);
      expect(Math.abs(deg)).toBeLessThanOrEqual(1);
      expect(card.querySelector('[data-testid="recap-washi"]')).not.toBeNull();
    }
  });

  it('the tilt is stable per note and never flat', () => {
    expect(noteTiltFor('a')).toBe(noteTiltFor('a'));
    for (const id of ['a', 'b', 'note-1', 'x'.repeat(30), '']) {
      const t = noteTiltFor(id);
      expect(t).not.toBe(0);
      expect(Math.abs(t)).toBeLessThanOrEqual(1);
    }
  });

  it('Notes paper has no dot grid (the owner wants the dots on Recap only); it keeps tokens and a lift shadow', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const block = /\.note-paper \{([^}]*)\}/.exec(css)![1];
    expect(block).not.toContain('radial-gradient');
    expect(block).not.toContain('background-image');
    expect(block).toContain('box-shadow');
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('the Recap pane is dot-grid paper in the foreground token (no hex), and the pane carries the class', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const block = /\.recap-paper \{([^}]*)\}/.exec(css)![1];
    expect(block).toContain('radial-gradient');
    expect(block).toContain('hsl(var(--foreground)');
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(readFileSync('src/components/views/TodayView.tsx', 'utf8')).toMatch(/ref=\{recapContentRef\} data-today-pane className="recap-paper /);
  });
});
