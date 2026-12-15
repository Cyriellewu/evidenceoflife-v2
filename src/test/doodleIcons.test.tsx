import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import * as Icons from '@/components/DoodleIcons';
import { sheetGroups, tabConfig } from '@/components/navConfig';

const all = Object.entries(Icons).filter(([k]) => k.startsWith('Doodle')) as [string, Icons.DoodleIcon][];

describe('DoodleIcons', () => {
  it('exports one icon per nav entry', () => {
    expect(all.length).toBeGreaterThanOrEqual(11);
  });

  it.each(all)('%s renders a decorative currentColor svg', (_name, Icon) => {
    const { container } = render(<Icon size={20} className="x" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toBeTruthy();
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('width')).toBe('20');
    expect(svg.getAttribute('stroke-linecap')).toBe('round');
    expect(svg.getAttribute('data-testid')).toMatch(/^doodle-icon-/);
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  it('nav config uses doodle icons, not lucide', () => {
    const icons = [...tabConfig.map((t) => t.icon), ...sheetGroups.flatMap((g) => g.items.map((i) => i.icon))];
    for (const icon of icons) expect(all.map(([, I]) => I)).toContain(icon);
  });
});

describe('Notes nav icon', () => {
  it('uses the spiral notepad, not the library books', () => {
    const notes = sheetGroups.flatMap((g) => g.items).find((i) => i.id === 'notes')!;
    expect(notes.icon).toBe(Icons.DoodleNotepad);
    const { getByTestId, container } = render(<notes.icon size={22} />);
    expect(getByTestId('doodle-icon-notepad')).toBeTruthy();
    expect(container.querySelector('[data-testid="doodle-icon-library"]')).toBeNull();
  });
});
