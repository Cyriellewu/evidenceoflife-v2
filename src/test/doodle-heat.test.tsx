import { render, screen } from '@testing-library/react';
import { vi, describe, expect, it } from 'vitest';
// No LanguageProvider here: render in English, as the assertions expect.
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
import { DoodleHeatCell, hatchPath } from '@/components/DoodleHeat';
import { LifeHeatmap } from '@/components/today/LifeHeatmap';
import type { Moment } from '@/types';

describe('DoodleHeatCell', () => {
  it('level 0 is a faint dot, not a grey square; levels 1-4 add denser hatching', () => {
    const { container, rerender } = render(<DoodleHeatCell level={0} color="red" />);
    expect(screen.getByTestId('doodle-heat-cell')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('path')).toHaveLength(0);
    const dot = screen.getByTestId('doodle-heat-empty');
    expect(dot.tagName.toLowerCase()).toBe('circle');
    expect(Number(dot.getAttribute('fill-opacity'))).toBeLessThanOrEqual(0.25);
    const strokes = [1, 2, 3, 4].map(l => (hatchPath(l as 1 | 2 | 3 | 4).match(/M/g) || []).length);
    expect(strokes).toEqual([1, 2, 3, 4]);
    rerender(<DoodleHeatCell level={3} color="red" variant={2} />);
    expect(screen.getByTestId('doodle-heat-cell')).toHaveAttribute('data-level', '3');
    expect(screen.getByTestId('doodle-heat-hatch')).toBeInTheDocument();
  });
  it('hatch strokes stay inside the 10x10 cell', () => {
    for (const l of [1, 2, 3, 4] as const) {
      const nums = hatchPath(l).match(/[\d.]+/g)!.map(Number);
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(1.5);
      expect(Math.max(...nums)).toBeLessThanOrEqual(8.5);
    }
  });
});

describe('LifeHeatmap', () => {
  it('renders one doodle cell per day (26 weeks x 7) and keeps the tooltip and legend', () => {
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const moments = [{ id: 'm1', date, text: 'x' }] as unknown as Moment[];
    render(<LifeHeatmap allMoments={moments} />);
    const cells = screen.getAllByTestId('life-heatmap-cell');
    expect(cells).toHaveLength(26 * 7);
    expect(cells.some(c => c.getAttribute('title')?.includes('1 activities'))).toBe(true);
    expect(screen.getByText('1 active days')).toBeInTheDocument();
    expect(screen.getByText('Less')).toBeInTheDocument();
    expect(cells[0].querySelector('[data-testid="doodle-heat-cell"]')).toHaveAttribute('aria-hidden', 'true');
  });
});
