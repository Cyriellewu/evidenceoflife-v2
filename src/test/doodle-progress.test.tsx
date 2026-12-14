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

import { DoodleBar, wobblyBar } from '@/components/DoodleProgress';

describe('DoodleBar', () => {
  it('draws a wobbly track and a marker fill, aria-hidden, keeping the value', () => {
    const { getByTestId } = render(<div className="relative"><DoodleBar pct={65} thickness={6} color="red" trackColor="gray" seed={2} /></div>);
    const svg = getByTestId('doodle-bar');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-progress', '65');
    expect(getByTestId('doodle-bar-track').getAttribute('d')).toBe(wobblyBar(100, 2));
    expect(getByTestId('doodle-bar-fill').getAttribute('d')).toBe(wobblyBar(65, 2));
    expect(getByTestId('doodle-bar-fill')).toHaveAttribute('stroke-width', '6');
    expect(getByTestId('doodle-bar-fill')).toHaveAttribute('vector-effect', 'non-scaling-stroke');
  });
  it('omits the fill at 0 and clamps above 100', () => {
    const { queryByTestId, rerender, getByTestId } = render(<DoodleBar pct={0} thickness={4} color="red" trackColor="gray" />);
    expect(queryByTestId('doodle-bar-fill')).toBeNull();
    rerender(<DoodleBar pct={250} thickness={4} color="red" trackColor="gray" />);
    expect(getByTestId('doodle-bar')).toHaveAttribute('data-progress', '100');
  });
  it('wobble stays inside the 4-unit box', () => {
    const ys = wobblyBar(100, 5).match(/ ([\d.]+)(?= L|$)/g)!.map(s => Number(s));
    expect(Math.min(...ys)).toBeGreaterThan(0.9);
    expect(Math.max(...ys)).toBeLessThan(3.1);
  });
});
