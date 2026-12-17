import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

describe('top-level nav lists exactly Day / Calendar / Map / Notes', () => {
  it('the config has the three page tabs and one sheet opener (Notes)', () => {
    expect(tabConfig.map((t) => t.id)).toEqual(['today', 'calendar', 'map']);
    expect(sheetGroups.flatMap((g) => g.items).map((i) => i.id)).toEqual(['notes']);
  });

  it('the phone drawer shows Day, Calendar, Map, Notes and the profile footer, nothing else', () => {
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></LanguageProvider>);
    const nav = screen.getByRole('dialog').querySelector('nav') as HTMLElement;
    expect(labels(nav)).toEqual(['Day', 'Calendar', 'Map', 'Notes']);
    expect(within(screen.getByTestId('drawer-footer')).getAllByRole('button')).toHaveLength(1);
  });

  it('the desktop rail shows Day, Calendar, Map, Notes, in Chinese too', () => {
    const { unmount } = render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(labels(screen.getByRole('navigation'))).toEqual(['Day', 'Calendar', 'Map', 'Notes']);
    unmount();
    localStorage.setItem('app-language', 'zh');
    render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(screen.getAllByRole('navigation')[0].querySelectorAll('button')).toHaveLength(4);
  });

  it('while a page that left the nav is open, Day (food, upcoming, habits) or Map (postmarks) stays lit', () => {
    const lit: Record<SheetKey, string> = { notes: 'notes', dues: 'today', habits: 'today', food: 'today', postmarks: 'map' };
    for (const [sheet, tab] of Object.entries(lit)) expect(tabForSheet(sheet as SheetKey)).toBe(tab);
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab={tabForSheet('postmarks')} activeSheet="postmarks" onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-current', 'true');
    cleanup();
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab={tabForSheet('food')} activeSheet="food" onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-current', 'true');
  });
});

describe('Plan carries the Upcoming and What to eat entries', () => {
  const renderPlan = (props: { onViewDues?: () => void; onOpenFood?: () => void }) =>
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

  it('Upcoming calls onViewDues and What to eat calls the food opener', () => {
    const onViewDues = vi.fn();
    const onOpenFood = vi.fn();
    renderPlan({ onViewDues, onOpenFood });
    const entries = screen.getByTestId('plan-shortcuts');
    fireEvent.click(within(entries).getByRole('button', { name: 'Upcoming' }));
    expect(onViewDues).toHaveBeenCalledTimes(1);
    expect(onOpenFood).not.toHaveBeenCalled();
    fireEvent.click(within(entries).getByRole('button', { name: 'What to eat' }));
    expect(onOpenFood).toHaveBeenCalledTimes(1);
  });

  it('uses doodle icons and shows no entry whose opener is missing', () => {
    renderPlan({ onOpenFood: vi.fn() });
    const entries = screen.getByTestId('plan-shortcuts');
    expect(within(entries).queryByRole('button', { name: 'Upcoming' })).toBeNull();
    expect(entries.querySelector('[data-testid="doodle-icon-bowl"]')).not.toBeNull();
  });
});

describe('the phone chrome has a visible menu button', () => {
  const chrome = (hideBar: boolean, onOpenChange = vi.fn()) =>
    render(<LanguageProvider><MobileNavChrome open={false} onOpenChange={onOpenChange} activeTab="today" onTabChange={vi.fn()} hideBar={hideBar} /></LanguageProvider>);

  it('with the top bar shown, Open menu is a drawn icon button that opens the drawer', () => {
    const onOpenChange = vi.fn();
    chrome(false, onOpenChange);
    const btn = screen.getByRole('button', { name: 'Open menu' });
    expect(btn.className).not.toContain('opacity-0');
    expect(btn.className).toMatch(/\bh-9\b/);
    expect(btn.querySelector('[data-testid="doodle-icon-menu"]')).not.toBeNull();
    fireEvent.click(btn);
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('on pages without a top bar (Day) the menu button is not drawn beside the date; it stays reachable by keyboard', () => {
    const onOpenChange = vi.fn();
    chrome(true, onOpenChange);
    const btn = screen.getByRole('button', { name: 'Open menu' });
    expect(btn.parentElement!.className).toContain('[&>button]:sr-only');
    fireEvent.click(btn);
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});
