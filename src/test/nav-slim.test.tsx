import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Navigation cleanup: the top level is Day / Calendar / Map / Notes (+ Profile).
// Upcoming and What to eat are entries at the top of Plan; Postmarks lives in Map.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
vi.mock('@/components/views/PlanTimelineView', () => ({ PlanTimelineView: () => <div data-testid="timeline-stub" /> }));

import { MobileNavChrome } from '@/components/MobileNavChrome';
import { SideNav } from '@/components/SideNav';
import { PlanView } from '@/components/views/PlanView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { sheetGroups, tabConfig, tabForSheet, type SheetKey } from '@/components/navConfig';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});
afterEach(cleanup);

const labels = (nav: HTMLElement) => within(nav).getAllByRole('button').map((b) => b.getAttribute('title') ?? b.textContent);

describe('top-level nav lists exactly Day / Calendar / Map (Notes is a sticky note on Day)', () => {
  it('the config has the three page tabs and no sheet opener', () => {
    expect(tabConfig.map((t) => t.id)).toEqual(['today', 'calendar', 'map']);
    expect(sheetGroups.flatMap((g) => g.items).map((i) => i.id)).toEqual([]);
  });

  it('the phone drawer lists Day, Calendar, Map, then Me (profile) last in its footer, nothing else', () => {
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></LanguageProvider>);
    const nav = screen.getByRole('dialog').querySelector('nav') as HTMLElement;
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Day', 'Calendar', 'Map']);
    const footer = within(screen.getByTestId('drawer-footer')).getAllByRole('button');
    expect(footer.map((b) => b.textContent)).toEqual(['Me']);
    expect(footer[0].querySelector('[data-testid="doodle-icon-profile"]')).not.toBeNull();
  });

  it('the desktop rail shows Day, Calendar, Map, in Chinese too', () => {
    const { unmount } = render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(labels(screen.getByRole('navigation'))).toEqual(['Day', 'Calendar', 'Map']);
    unmount();
    localStorage.setItem('app-language', 'zh');
    render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(screen.getAllByRole('navigation')[0].querySelectorAll('button')).toHaveLength(3);
  });

  it('while a page that left the nav is open, Day (notes, upcoming, habits) or Map (postmarks) stays lit', () => {
    const lit: Record<SheetKey, string> = { notes: 'today', dues: 'today', habits: 'today', postmarks: 'map' };
    for (const [sheet, tab] of Object.entries(lit)) expect(tabForSheet(sheet as SheetKey)).toBe(tab);
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab={tabForSheet('postmarks')} onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
    cleanup();
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab={tabForSheet('habits')} onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Plan carries the Upcoming entry and no What to eat entry', () => {
  const renderPlan = (props: { onViewDues?: () => void; upcoming?: { id: string; title: string; due_date: string }[] }) =>
    render(
      <LanguageProvider>
        <PlanView
          date="2026-06-10"
          todos={[]}
          stepsByParent={{}}
          toggleRecurring={vi.fn()}
          addTodo={vi.fn()}
          updateTodo={vi.fn()}
          deleteTodo={vi.fn()}
          restoreTodo={vi.fn()}
          addStep={vi.fn()}
          toggleStep={vi.fn()}
          deleteStep={vi.fn()}
          startStepTimer={vi.fn()}
          stopStepTimer={vi.fn()}
          updateStepPlanTime={vi.fn()}
          updateStepTitle={vi.fn()}
          updateStepLink={vi.fn()}
          {...props}
        />
      </LanguageProvider>,
    );

  const due = [{ id: 'd1', title: 'Essay', due_date: '2026-06-12' }];

  it('Upcoming calls onViewDues, and Plan has no What to eat entry', () => {
    const onViewDues = vi.fn();
    renderPlan({ onViewDues, upcoming: due });
    fireEvent.click(within(screen.getByTestId('plan-shortcuts')).getByRole('button', { name: 'Upcoming' }));
    expect(onViewDues).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'What to eat' })).toBeNull();
    expect(screen.queryByText('what to eat?')).toBeNull();
  });

  it('with nothing due Plan keeps the quiet line, and tapping it opens all the dues', () => {
    const onViewDues = vi.fn();
    renderPlan({ onViewDues, upcoming: [] });
    const line = screen.getByTestId('plan-nothing-due');
    expect(line).toHaveTextContent('nothing due this week');
    fireEvent.click(line);
    expect(onViewDues).toHaveBeenCalledTimes(1);
  });
});

describe('the phone opens its side drawer by the left-edge swipe only (owner rejected ☰, doodle and logo openers)', () => {
  const chrome = (hideBar: boolean, onOpenChange = vi.fn(), onTabChange = vi.fn()) =>
    render(<LanguageProvider><MobileNavChrome open={false} onOpenChange={onOpenChange} activeTab="today" onTabChange={onTabChange} hideBar={hideBar} /></LanguageProvider>);

  for (const hideBar of [false, true]) {
    it(`${hideBar ? 'on Day and Profile (no bar)' : 'with the top bar shown'} nothing visible opens the drawer; a keyboard-only Open menu still does`, () => {
      const onOpenChange = vi.fn();
      chrome(hideBar, onOpenChange);
      const btn = screen.getByRole('button', { name: 'Open menu' });
      expect(btn.className).toContain('sr-only');
      expect(btn.className).toContain('focus-visible:not-sr-only');
      expect(btn.querySelector('img, svg')).toBeNull();
      expect(btn.textContent).not.toContain('☰');
      fireEvent.click(btn);
      expect(onOpenChange).toHaveBeenCalledWith(true);
    });
  }

  it('Profile keeps no separate opener line above the cover photo', () => {
    render(<LanguageProvider><MobileNavChrome open={false} onOpenChange={vi.fn()} activeTab="profile" onTabChange={vi.fn()} hideBar /></LanguageProvider>);
    expect(screen.queryByTestId('mobile-opener-line')).toBeNull();
  });

  it('a tap on a drawer line starts closing the drawer, then goes there; lines are handwritten', async () => {
    const onOpenChange = vi.fn();
    const onTabChange = vi.fn();
    render(<LanguageProvider><MobileNavChrome open onOpenChange={onOpenChange} activeTab="today" onTabChange={onTabChange} /></LanguageProvider>);
    const map = screen.getByRole('button', { name: 'Map' });
    expect(map.querySelector('[data-testid="nav-label"]')!.className).toContain('font-handwriting');
    fireEvent.click(map);
    // The card starts sliding in the same tap; the state and the page follow a couple of frames later.
    expect(onTabChange).not.toHaveBeenCalled();
    await waitFor(() => expect(onTabChange).toHaveBeenCalledWith('map'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Index renders no bottom tab row and reserves no space for one', () => {
    const index = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(index).not.toMatch(/PhoneTabBar|phone-nav-space|usePhoneNavSpace/);
  });
});
