import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoodleBreakdownBar } from '@/components/views/today/DoodleBreakdownBar';
import { WORK_TYPE_META } from '@/lib/workType';

const types = Object.keys(WORK_TYPE_META).slice(0, 3) as (keyof typeof WORK_TYPE_META)[];
const items = types.map((t, i) => ({
  key: t,
  pct: [50, 30, 20][i],
  color: WORK_TYPE_META[t].color,
  title: `${WORK_TYPE_META[t].label} · ${[50, 30, 20][i]}%`,
}));

describe('DoodleBreakdownBar', () => {
  it('keeps one segment and one title per item', () => {
    const { container } = render(<DoodleBreakdownBar items={items} />);
    expect(screen.getAllByTestId('breakdown-seg')).toHaveLength(3);
    const titles = screen.getAllByTestId('breakdown-hit').map((e) => e.getAttribute('title'));
    expect(titles).toEqual(items.map((i) => i.title));
    expect(container.querySelector('pattern')).not.toBeNull();
  });
  it('fills with the work-type colour and overlays a hatch', () => {
    render(<DoodleBreakdownBar items={items} />);
    screen.getAllByTestId('breakdown-seg').forEach((g, i) => {
      const [ink, hatch] = Array.from(g.querySelectorAll('path'));
      expect(ink.getAttribute('fill')).toBe(items[i].color);
      expect(hatch.getAttribute('fill')).toMatch(/^url\(#.+-hatch\)$/);
    });
  });
});
