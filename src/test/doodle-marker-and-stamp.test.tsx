import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CityLandmark, CityMonogram, CITY_STAMP_CLASS } from '@/components/CityLandmark';
import { photoMarkerHtml } from '@/lib/photoMarker';

describe('photo marker', () => {
  it('is a hand-drawn frame with a stroked tail, not a dark rotated square', () => {
    for (const selected of [false, true]) {
      const html = photoMarkerHtml('https://x.test/a.jpg', 'hsl(20 70% 50%)', selected, 'Cafe');
      expect(html).toContain('data-doodle-marker');
      expect(html).not.toContain('rotate(45deg)');
      expect(html).not.toContain('rgba(56, 43, 36');
      expect((html.match(/<path /g) ?? []).length).toBe(2);
      expect(html).toContain('stroke-linecap="round"');
      expect(html).toContain('alt="Cafe"');
    }
  });
});

describe('city stamps', () => {
  it('draw the landmark through the wobble filter inside a hand-drawn border', () => {
    const { container } = render(<CityLandmark landmark="new-york" className="h-10 w-10" />);
    const svg = container.querySelector('svg[data-doodle-landmark]');
    expect(svg).toBeTruthy();
    expect(svg!.querySelector('filter feDisplacementMap')).toBeTruthy();
    expect(svg!.querySelector('g[filter]')).toBeTruthy();
    expect(svg!.querySelector('path[stroke-linecap="round"][fill="none"]')).toBeTruthy();
  });
  it('are small: 32px, not the old 40px, for both landmark and monogram tiles', () => {
    expect(CITY_STAMP_CLASS).toContain('h-8 w-8');
    expect(CITY_STAMP_CLASS).not.toMatch(/h-10|w-10/);
  });
  it('monogram gets a dashed hand-drawn outline', () => {
    const { getByTestId } = render(<CityMonogram name="Portland" />);
    expect(getByTestId('city-monogram').className).toContain('border-dashed');
  });
});
