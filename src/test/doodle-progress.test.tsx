import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DoodleRing } from '@/components/DoodleProgress';
import { wobblyArc } from '@/lib/timeRing';

afterEach(cleanup);

describe('DoodleRing', () => {
  it('draws the wobbly arc, aria-hidden, filled via pathLength', () => {
    const { getByTestId } = render(<DoodleRing ratio={0.4} size={44} color="red" trackColor="gray" seed={3} />);
    const svg = getByTestId('doodle-ring');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-progress', '40');
    const fill = getByTestId('doodle-ring-fill');
    expect(fill.getAttribute('d')).toBe(wobblyArc(-90, 270, 3));
    expect(fill).toHaveAttribute('pathLength', '100');
    expect(fill).toHaveAttribute('stroke-dashoffset', '60');
    expect(getByTestId('doodle-ring-track').getAttribute('d')).toBe(wobblyArc(-90, 270, 3));
  });
  it('clamps out-of-range ratios', () => {
    const { getByTestId } = render(<DoodleRing ratio={2} size={44} color="red" trackColor="gray" />);
    expect(getByTestId('doodle-ring-fill')).toHaveAttribute('stroke-dashoffset', '0');
  });
});

import { CompactHabitCard } from '@/components/views/dues/DueCards';
import type { DueWithStats } from '@/hooks/useDues';

describe('CompactHabitCard check-in ring', () => {
  it('uses the doodle ring and keeps its aria-label and count', () => {
    const due = { id: 'h1', title: 'Stretch', targetCount: 3, dailyCounts: {} } as unknown as DueWithStats;
    const { getByRole, getByTestId } = render(<CompactHabitCard due={due} onIncrement={() => {}} onToggleExpand={() => {}} expanded={false} />);
    const btn = getByRole('button', { name: 'Check in: Stretch' });
    expect(btn).toHaveTextContent('0/3');
    expect(getByTestId('checkin-ring')).toHaveAttribute('aria-hidden', 'true');
  });
});
