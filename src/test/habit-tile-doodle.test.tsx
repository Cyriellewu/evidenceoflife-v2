import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { format } from 'date-fns';
import { HabitTile } from '@/components/views/HabitsView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { DueWithStats } from '@/hooks/useDues';

const NOW = new Date('2026-06-10T15:00:00');
const TODAY = format(NOW, 'yyyy-MM-dd');

function habit(count: number): DueWithStats {
  return {
    id: 'habit-1',
    title: 'Stretch',
    targetCount: 1,
    dailyCounts: count ? { [TODAY]: count } : {},
    currentStreak: 0,
    habit_category: null,
  } as unknown as DueWithStats;
}

function renderTile(count: number) {
  return render(
    <LanguageProvider>
      <HabitTile
        habit={habit(count)}
        hue="sage"
        expanded={false}
        onToggleExpand={vi.fn()}
        onIncrement={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />
    </LanguageProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('HabitTile doodle', () => {
  it('circles today in the habit ink colour once the goal is met, without animating on open', () => {
    renderTile(1);
    const circle = screen.getByTestId('doodle-circle');
    expect(circle.querySelector('path')!.getAttribute('stroke')).toBe('hsl(var(--habit-hue-sage))');
    expect(circle.querySelector('path')).not.toHaveClass('doodle-draw');
  });

  it('shows no circle while today is not met', () => {
    renderTile(0);
    expect(screen.queryByTestId('doodle-circle')).toBeNull();
  });
});
