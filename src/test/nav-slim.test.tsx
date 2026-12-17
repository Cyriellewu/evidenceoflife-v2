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
import { PhoneTabBar } from '@/components/PhoneTabBar';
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

  it('the phone bottom row shows Day, Calendar, Map, Notes and Me (layout a), nothing else', () => {
    render(<LanguageProvider><PhoneTabBar activeTab="today" onTabChange={vi.fn()} layout="a" /></LanguageProvider>);
    const row = screen.getByTestId('phone-tab-bar');
    expect(within(row).getAllByRole('button').map((b) => b.textContent)).toEqual(['Day', 'Calendar', 'Map', 'Notes', 'Me']);
  });

  it('layout b keeps the four places as words and puts Me at the end as the avatar', () => {
    render(<LanguageProvider><PhoneTabBar activeTab="profile" onTabChange={vi.fn()} layout="b" /></LanguageProvider>);
    const buttons = within(screen.getByTestId('phone-tab-bar')).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Day', 'Calendar', 'Map', 'Notes', '']);
    expect(buttons[4]).toHaveAccessibleName('Me');
    expect(buttons[4]).toHaveAttribute('aria-current', 'page');
  });

  it('the desktop rail shows Day, Calendar, Map, Notes, in Chinese too', () => {
    const { unmount } = render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(labels(screen.getByRole('navigation'))).toEqual(['Day', 'Calendar', 'Map', 'Notes']);
    unmount();
    localStorage.setItem('app-language', 'zh');
    render(<LanguageProvider><SideNav activeTab="today" onTabChange={vi.fn()} variant="panel" /></LanguageProvider>);
    expect(screen.getAllByRole('navigation')[0].querySelectorAll('button')).toHaveLength(4);
  });

  it('while a page that left the nav is open, Day (upcoming, habits) or Map (postmarks) stays lit', () => {
    const lit: Record<SheetKey, string> = { notes: 'notes', dues: 'today', habits: 'today', postmarks: 'map' };
    for (const [sheet, tab] of Object.entries(lit)) expect(tabForSheet(sheet as SheetKey)).toBe(tab);
    render(<LanguageProvider><PhoneTabBar activeTab={tabForSheet('postmarks')} onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
    cleanup();
    render(<LanguageProvider><PhoneTabBar activeTab={tabForSheet('habits')} onTabChange={vi.fn()} /></LanguageProvider>);
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-current', 'page');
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

describe('the phone has no ☰ menu (pm-33)', () => {
  it('the top bar carries no menu button, with or without its bar', () => {
    const { unmount } = render(<LanguageProvider><MobileNavChrome /></LanguageProvider>);
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
    expect(document.querySelector('[data-testid="doodle-icon-menu"]')).toBeNull();
    unmount();
    render(<LanguageProvider><MobileNavChrome hideBar /></LanguageProvider>);
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a tap on a word goes there; the row uses handwriting and ink, no glass', () => {
    const onTabChange = vi.fn();
    render(<LanguageProvider><PhoneTabBar activeTab="today" onTabChange={onTabChange} /></LanguageProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(onTabChange).toHaveBeenCalledWith('notes');
    const row = screen.getByTestId('phone-tab-bar');
    expect(row.className).not.toMatch(/glass/);
    expect(screen.getByRole('button', { name: 'Notes' }).className).toContain('font-handwriting');
  });

  it('slides away while typing and leaves the tab order', () => {
    render(<LanguageProvider><PhoneTabBar activeTab="today" onTabChange={vi.fn()} hidden /></LanguageProvider>);
    const row = screen.getByTestId('phone-tab-bar');
    expect(row).toHaveAttribute('aria-hidden', 'true');
    expect(row.hasAttribute('inert')).toBe(true);
    expect(row.className).toContain('translate-y-full');
  });
});
