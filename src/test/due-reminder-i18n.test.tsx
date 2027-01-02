import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DueCard } from '@/components/views/dues/DueCard';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { DueWithStats } from '@/hooks/useDues';
import type { DueReminder } from '@/hooks/useDueReminders';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true }) }));

afterEach(() => { cleanup(); localStorage.clear(); });

const noop = () => {};
const due = { id: 'd1', title: 'Return books', due_date: '2026-04-10', is_completed: false, habit_category: null, steps: [], links: [], photos: [], totalSeconds: 0, totalCount: 0 } as unknown as DueWithStats;
const reminder = { id: 'r1', due_id: 'd1', reminder_type: 'browser', remind_before_minutes: 1440, is_active: true, is_recurring: false, recurring_interval_days: null } as unknown as DueReminder;

function renderCard(lang: 'en' | 'zh') {
  localStorage.setItem('app-language', lang);
  render(
    <LanguageProvider>
      <DueCard
        due={due}
        onUpdate={noop} onDelete={noop} onAddToToday={noop} justAdded={false} dueReminders={[reminder]}
        onUpsertReminder={noop} onRemoveReminder={noop} onToggleReminder={noop}
        onAddStep={noop} onToggleStep={noop} onDeleteStep={noop} onIncrementHabitCount={noop} onSetHabitCount={noop}
      />
    </LanguageProvider>,
  );
}

describe('DueCard reminder popover copy', () => {
  it('is written in Chinese when the app is in zh', () => {
    renderCard('zh');
    fireEvent.click(screen.getByRole('button', { name: '提醒' }));
    expect(screen.getByText('提前1天', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('浏览器通知')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '提前1周' })).toHaveLength(2); // browser + email
    expect(screen.getByRole('switch', { name: '关闭提醒' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '删除提醒' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/before|Browser|Reminders/);
  });

  it('keeps the English copy in en', () => {
    renderCard('en');
    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }));
    expect(screen.getByText('1d before')).toBeInTheDocument();
    expect(screen.getByText('Browser notification')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '1 week before' })).toHaveLength(2);
  });
});

describe('DueCard done step', () => {
  it('fades a done step on every wrapped line instead of one strike across the block', () => {
    localStorage.setItem('app-language', 'en');
    const withSteps = { ...due, steps: [{ id: 's1', due_id: 'd1', title: 'Find the library card, then check which books are still at home and pack them', is_completed: true, completed_at: null, sort_order: 0 }] } as unknown as DueWithStats;
    render(
      <LanguageProvider>
        <DueCard
          due={withSteps}
          onUpdate={noop} onDelete={noop} onAddToToday={noop} justAdded={false} dueReminders={[]}
          onUpsertReminder={noop} onRemoveReminder={noop} onToggleReminder={noop}
          onAddStep={noop} onToggleStep={noop} onDeleteStep={noop} onIncrementHabitCount={noop} onSetHabitCount={noop}
        />
      </LanguageProvider>,
    );
    const text = screen.getByTestId('due-step-done-text');
    expect(text.tagName).toBe('SPAN');
    // The faded ink is on the wrapping block, so each line of the title is muted.
    expect(text.parentElement).toHaveClass('text-muted-foreground/50');
    expect(text.className).not.toMatch(/inline-block|truncate|line-through/);
    // No single doodle stroke drawn over the whole block.
    expect(text.parentElement!.querySelector('svg')).toBeNull();
    expect(screen.queryByTestId('doodle-strike-text')).toBeNull();
  });
});
