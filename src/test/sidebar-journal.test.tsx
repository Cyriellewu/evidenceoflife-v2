import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SideNav } from '@/components/SideNav';
import { DoodleSun } from '@/components/DoodleIcons';
import { MobileNavChrome } from '@/components/MobileNavChrome';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

function renderNav(expand: boolean) {
  const props = { activeTab: 'today', onTabChange: vi.fn() } as unknown as Parameters<typeof SideNav>[0];
  const utils = render(<MemoryRouter><SideNav {...props} /></MemoryRouter>);
  if (expand) fireEvent.click(screen.getByTitle('Expand sidebar'));
  return utils;
}

describe('journal-style sidebar', () => {
  it('logo sits directly on the sidebar: no plate on the row or the icon wrapper', () => {
    renderNav(true);
    const row = screen.getByTitle('Collapse sidebar');
    expect(row.className).not.toMatch(/bg-\[hsl\(var\(--surface/);
    const wrap = row.querySelector('img')!.parentElement!.parentElement!;
    expect(wrap.className).not.toMatch(/bg-|shadow-/);
  });

  it('draws the right edge and group dividers by hand, not as straight borders', () => {
    renderNav(true);
    expect(screen.getAllByTestId('doodle-wavy-line').length).toBe(1);
    // Notes moved to a sticky on Day, so the rail has one group and no divider to draw.
    // Any divider that does appear must still be the hand-drawn rule, never a border.
    expect(screen.queryAllByTestId('doodle-rule')).toHaveLength(0);
    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('nav-paper');
    expect(aside.className).toContain('border-transparent');
    expect(aside.innerHTML).not.toMatch(/border-t border-border/);
  });

  it('has no washi tape on the logo row (it read as a stray block, clipped by the top edge)', () => {
    renderNav(true);
    expect(screen.queryByTestId('recap-washi')).toBeNull();
  });

  it('nav icons are inked twice (a faint second pass)', () => {
    const { container } = render(<DoodleSun />);
    expect(container.querySelector('g[data-sketch]')).toBeTruthy();
  });

  it('still exposes aria-current and the collapsed rail', () => {
    renderNav(false);
    expect(document.querySelector('nav button[aria-current="page"]')).toBeTruthy();
    expect(screen.queryByTestId('sidenav-wordmark')).toBeNull();
  });

  it('the phone drawer is on the same dot paper (owner: it was missing on phone)', () => {
    render(<MemoryRouter><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('dialog').className).toContain('nav-paper');
  });
});
