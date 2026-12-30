import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanDrift } from '@/components/today/PlanDrift';
import { DueNotifications } from '@/components/DueNotifications';
import { DueCard } from '@/components/views/dues/DueCard';
import { LifeHeatmap } from '@/components/today/LifeHeatmap';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import type { DueWithStats } from '@/hooks/useDues';

// Owner rule: after a gap the app never shows "you should have, but didn't"
// information — no streaks, no missed counts, no percentage of plan, no
// unlogged hours. A past deadline is stated, not painted red.

const read = (path: string) => readFileSync(path, 'utf8');

// The opened deadline reads "now" from the demo anchor (Wed 2026-04-08, noon).
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true }) }));

beforeEach(() => { localStorage.setItem('app-language', 'en'); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('Recap gap', () => {
  it('offers "+ Fill in" without counting the unlogged hours', () => {
    const src = read('src/components/views/TodayView.tsx');
    expect(src).toContain('data-testid="recap-fill-in"');
    expect(src).not.toMatch(/unlogged`/);
    expect(src).not.toContain('中间空了');
  });
});

describe('Habits', () => {
  it('shows no streak number or flame on the tile or in the details card', () => {
    const src = read('src/components/views/HabitsView.tsx');
    expect(src).not.toMatch(/\{streak\}d/);
    expect(src).not.toContain('连续');
    expect(src).not.toMatch(/-day streak/);
    expect(src).not.toContain('DoodleFlame');
  });

  it('the 28-day punch card has no "x / 28 days" counter', () => {
    expect(read('src/components/views/dues/DueCards.tsx')).not.toContain('/ 28 days');
  });
});

describe('PlanDrift', () => {
  const day = '2026-04-08';
  const iso = (h: number, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
  const todo = (over: Partial<Todo>): Todo =>
    ({
      id: Math.random().toString(36), title: 'Draft notes', date: day, is_completed: false, tags: ['work'],
      created_at: iso(5), timer_started_at: iso(9), timer_ended_at: iso(10), timer_seconds: 0, progress: 0, ...over,
    }) as Todo;
  // One hour planned and done, one hour planned and never started (a "skipped" task before).
  const done = todo({ id: 'done', title: 'Write intro', is_completed: true, timer_started_at: iso(9), timer_ended_at: iso(10), timer_seconds: 3600 });
  const untouched = todo({ id: 'skip', title: 'Write outro', timer_started_at: iso(11), timer_ended_at: iso(12) });

  for (const collapsed of [true, false]) {
    it(`states one focused figure: no planned-vs-actual pair, no % or skipped count (${collapsed ? 'collapsed' : 'open'})`, () => {
      render(
        <LanguageProvider>
          <PlanDrift allTodos={[done, untouched]} completedTodos={[done]} allMoments={[]} todayDateStr={day} defaultCollapsed={collapsed} />
        </LanguageProvider>,
      );
      const text = document.body.textContent ?? '';
      // PM audit 2026-12-28: "Planned … · Actual …" contradicted the focused total and is a you-should-have comparison.
      expect(text).toMatch(/1h\s*focused/);
      expect(text).not.toMatch(/Planned \d|Actual \d/);
      expect(text).not.toMatch(/\d+%/);
      expect(text).not.toMatch(/\d+ skipped/);
    });
  }

  it('Chinese: one 专注 figure, no 计划 · 实际 pair and no 计划时间的 %', () => {
    localStorage.setItem('app-language', 'zh');
    render(
      <LanguageProvider>
        <PlanDrift allTodos={[done, untouched]} completedTodos={[done]} allMoments={[]} todayDateStr={day} defaultCollapsed />
      </LanguageProvider>,
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('专注');
    expect(text).not.toMatch(/计划 \d|实际 \d/);
    expect(text).not.toContain('计划时间的');
    expect(text).not.toContain('项没赶上');
  });

  for (const lang of ['en', 'zh'] as const) {
    it(`lists no "Skipped" / 没赶上 tasks under the chart (${lang}, open)`, () => {
      localStorage.setItem('app-language', lang);
      render(
        <LanguageProvider>
          <PlanDrift allTodos={[done, untouched]} completedTodos={[done]} allMoments={[]} todayDateStr={day} defaultCollapsed={false} />
        </LanguageProvider>,
      );
      const text = document.body.textContent ?? '';
      expect(text).not.toContain('Skipped');
      expect(text).not.toContain('没赶上');
    });
  }
});

describe('Recap plan outline', () => {
  it('a planned task that never started carries no "Skipped" / 没赶上 pill, and the copy is gone', () => {
    expect(read('src/components/views/TodayView.tsx')).not.toContain("t('recap.missed')");
    expect(read('src/components/today/PlanDrift.tsx')).not.toContain("t('drift.missed')");
    const copy = read('src/hooks/useLanguage.tsx');
    expect(copy).not.toContain('没赶上');
    expect(copy).not.toMatch(/'(recap|drift)\.missed'/);
  });
});

describe('Profile heatmap', () => {
  it('draws empty days as faint dots and days with entries in colour', () => {
    const today = new Date('2026-04-08T12:00:00');
    render(
      <LanguageProvider>
        <LifeHeatmap allMoments={[{ id: 'm1', date: '2026-04-08', text: 'Walk', tags: [], createdAt: today.toISOString() } as never]} showHeader={false} today={today} />
      </LanguageProvider>,
    );
    expect(screen.getAllByTestId('doodle-heat-empty').length).toBeGreaterThan(10);
    expect(screen.getAllByTestId('doodle-heat-hatch').length).toBeGreaterThan(0);
  });
});

describe('Overdue dues', () => {
  const now = new Date('2026-04-10T12:00:00');

  // Was: the opened card said "due 2d 2h ago" (and "1d 12h left" before the date).
  // Now it says the same date word as the row, plus a 24h time when there is one:
  // a past deadline is stated as a day, never counted against you.
  const noop = () => {};
  const openCard = (due_date: string) => render(
    <LanguageProvider>
      <DueCard
        due={{ id: 'd1', title: 'Return books', due_date, is_completed: false, habit_category: null, steps: [], links: [], photos: [], totalSeconds: 0, totalCount: 0 } as unknown as DueWithStats}
        onUpdate={noop} onDelete={noop} onAddToToday={noop} justAdded={false} dueReminders={[]}
        onUpsertReminder={noop} onRemoveReminder={noop} onToggleReminder={noop}
        onAddStep={noop} onToggleStep={noop} onDeleteStep={noop} onIncrementHabitCount={noop} onSetHabitCount={noop}
      />
    </LanguageProvider>,
  );

  for (const [lang, due_date, word] of [
    ['en', '2026-04-07T21:00', 'yesterday · 21:00'],
    ['en', '2026-04-03T09:30', 'Apr 3 · 09:30'],
    ['en', '2026-04-10T09:30', 'Fri · 09:30'],
    ['zh', '2026-04-07T21:00', '昨天 · 21:00'],
    ['zh', '2026-04-03T09:30', '4月3日 · 09:30'],
  ] as const) {
    it(`the opened deadline says "${word}" (${lang}): no countdown, no "due … ago"`, () => {
      localStorage.setItem('app-language', lang);
      openCard(due_date);
      expect(screen.getByTestId('due-card-date').textContent).toBe(word);
      const text = document.body.textContent ?? '';
      expect(text).not.toMatch(/\bago\b|\bleft\b|overdue|\d+d \d+h/);
      expect(text).not.toMatch(/前到期|剩余|逾期/);
    });
  }

  it('a date-only deadline does not repeat the row\'s date word, and still counts nothing', () => {
    openCard('2026-04-03');
    expect(screen.queryByTestId('due-card-date')).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/\bago\b|\bleft\b|overdue/);
  });

  it('the opened deadline has no square "Mark done" box: the row\'s ring completes it', () => {
    openCard('2026-04-10');
    expect(screen.queryByRole('button', { name: /mark done/i })).toBeNull();
    expect(read('src/components/views/dues/DueCard.tsx')).not.toContain('getTimeLeft');
  });

  it('a past deadline pops no toast at all', async () => {
    const past = new Date(Date.now() - 3 * 24 * 3600_000).toISOString();
    const due = { id: 'd1', title: 'Return books', due_date: past, is_completed: false } as unknown as DueWithStats;
    const { container } = render(<LanguageProvider><DueNotifications dues={[due]} onNavigateToDues={() => {}} /></LanguageProvider>);
    expect(container.textContent).toBe('');
    expect(screen.queryByText('Return books')).toBeNull();
  });

  it('a deadline tomorrow toasts in muted colours; one in three days does not toast', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(15, 0, 0, 0);
    const later = new Date();
    later.setDate(later.getDate() + 3);
    const dues = [
      { id: 't1', title: 'Essay draft', due_date: tomorrow.toISOString(), is_completed: false },
      { id: 't3', title: 'Tax form', due_date: later.toISOString(), is_completed: false },
    ] as unknown as DueWithStats[];
    render(<LanguageProvider><DueNotifications dues={dues} onNavigateToDues={() => {}} /></LanguageProvider>);
    const label = await screen.findByText('Tomorrow');
    expect(label.className).toContain('text-muted-foreground');
    expect(document.body.innerHTML).not.toMatch(/red-500|orange-500|destructive/);
    expect(screen.queryByText('Tax form')).toBeNull();
  });
});

describe('Year and Dues headers', () => {
  it('the Year page keeps cumulative totals but drops the per-day average', () => {
    const src = read('src/components/views/LifeCalendar.tsx');
    expect(src).not.toContain('日均记录');
    expect(src).not.toContain("'Per Day'");
    expect(src).toContain('Total Moments');
  });

  it('past deadlines sit under "Earlier" with no count', () => {
    const src = read('src/components/views/DuesView.tsx');
    expect(src).toContain("overdue: 'Earlier'");
    expect(src).toContain("overdue: '之前的'");
    expect(src).not.toContain("overdue: 'Overdue'");
    expect(src).toMatch(/group\.key !== 'overdue' &&/);
  });
});
