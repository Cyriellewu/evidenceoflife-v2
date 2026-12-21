import { cleanup, render } from '@testing-library/react';
import { vi, afterEach, describe, expect, it } from 'vitest';
// No LanguageProvider here: render in English, as the assertions expect.
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
import { LifeHeatmap } from '@/components/today/LifeHeatmap';

afterEach(cleanup);

// 26 weeks back from Thu 17 Dec 2026 starts on Sun 21 Jun, so June is a two-column sliver before July.
const today = new Date(2026, 11, 17, 12, 0, 0);

describe('Profile activity heatmap clipping', () => {
  it('keeps the weekday letters outside the sideways scroller, so scrolling to "now" cannot cut them off', () => {
    const { container } = render(<LifeHeatmap allMoments={[]} showHeader={false} today={today} />);
    const scroller = container.querySelector('.overflow-x-auto') as HTMLElement;
    expect(scroller).toBeTruthy();
    const letters = Array.from(container.querySelectorAll('span')).filter(s => ['M', 'W', 'F'].includes(s.textContent ?? ''));
    expect(letters).toHaveLength(3);
    letters.forEach(l => expect(scroller.contains(l)).toBe(false));
  });

  it('never prints two month names closer than three columns (no "Jun Jul" pile-up)', () => {
    const { container } = render(<LifeHeatmap allMoments={[]} showHeader={false} today={today} />);
    const scroller = container.querySelector('.overflow-x-auto') as HTMLElement;
    const labels = Array.from(scroller.querySelectorAll<HTMLElement>('span[style*="left"]'));
    expect(labels.length).toBeGreaterThan(3);
    const xs = labels.map(l => parseFloat(l.style.left));
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(3 * 12);
    expect(labels.map(l => l.textContent)).not.toContain('Jun');
    expect(labels.map(l => l.textContent)).toContain('Jul');
  });
});
