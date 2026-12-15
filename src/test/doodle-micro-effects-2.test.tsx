import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DoodleSun, NavDoodleIcon } from '@/components/DoodleIcons';
import { WeekDateBar } from '@/components/WeekDateBar';
import { MapView } from '@/components/views/MapView';
import { MobileNavChrome } from '@/components/MobileNavChrome';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

const css = readFileSync('src/index.css', 'utf8');
const tailwind = readFileSync('tailwind.config.ts', 'utf8');

describe('empty-state arrow nudge', () => {
  it('runs three iterations then rests, instead of looping forever', () => {
    const rule = css.match(/\.doodle-nudge\s*\{\s*animation:([^}]*)\}/)![1];
    expect(rule).toMatch(/\s3;?\s*$/);
    expect(rule).not.toContain('infinite');
  });
});

describe('selected-date circle', () => {
  it('draws a fresh circle on the newly selected day only when the selection changes', () => {
    const props = { todayDate: new Date(2026, 3, 8), onDateSelect: () => {}, circleSelected: true };
    const { rerender } = render(<WeekDateBar selectedDate={new Date(2026, 3, 8)} {...props} />);
    const first = screen.getByTestId('doodle-circle');
    expect(first.parentElement).toHaveTextContent('8');
    rerender(<WeekDateBar selectedDate={new Date(2026, 3, 8)} {...props} />);
    expect(screen.getByTestId('doodle-circle')).toBe(first); // same render: untouched
    rerender(<WeekDateBar selectedDate={new Date(2026, 3, 10)} {...props} />);
    const next = screen.getByTestId('doodle-circle');
    expect(next).not.toBe(first);
    expect(next.parentElement).toHaveTextContent('10');
    expect(next.querySelector('path')).toHaveClass('doodle-draw');
  });
});

describe('nav icon redraw', () => {
  it('redraws only when it becomes active while mounted', () => {
    const { rerender } = render(<NavDoodleIcon icon={DoodleSun} active />);
    const icon = () => screen.getByTestId('doodle-icon-sun');
    expect(icon()).not.toHaveClass('doodle-icon-draw'); // active on first render: no replay
    expect(icon()).toHaveClass('doodle-nav-icon');
    rerender(<NavDoodleIcon icon={DoodleSun} active={false} />);
    expect(icon()).not.toHaveClass('doodle-icon-draw');
    rerender(<NavDoodleIcon icon={DoodleSun} active />);
    expect(icon()).toHaveClass('doodle-icon-draw');
    expect([...icon().querySelectorAll('path')].every(p => p.getAttribute('pathLength') === '1')).toBe(true);
  });

  it('tilts 4deg over 150ms on hover-capable pointers and is gated by reduced motion', () => {
    expect(css).toMatch(/prefers-reduced-motion: no-preference\) and \(hover: hover\)\s*\{\s*button:hover > \.doodle-nav-icon \{ transform: rotate\(4deg\)/);
    expect(css).toMatch(/\.doodle-nav-icon \{ transition: transform 150ms/);
    expect(css).toMatch(/\.doodle-icon-draw path \{[^}]*360ms/);
  });
});

describe('city stamp press', () => {
  const city = (id: string, name: string): CityWithPlaces => ({
    id, name, country: 'Iceland', lat: 64, lng: -21, totalVisits: 1,
    places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat: 64, lng: -21,
      visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
  });

  it('scales the stamp only after the row is pressed', async () => {
    render(<LanguageProvider><MapView moments={[]} placesData={{ cities: [city('rey', 'Reykjavik')], loading: false }} /></LanguageProvider>);
    const row = await screen.findByRole('button', { name: /^Reykjavik / });
    const stamp = within(row).getByTestId('city-monogram');
    expect(stamp).not.toHaveClass('doodle-stamp-press');
    fireEvent.pointerDown(row);
    expect(within(row).getByTestId('city-monogram')).toHaveClass('doodle-stamp-press');
  });

  it('is a 220ms scale .94 to 1.04 to 1, no-preference only', () => {
    expect(css).toMatch(/@keyframes doodle-stamp-press \{ 0% \{ transform: scale\(0\.94\); \} 55% \{ transform: scale\(1\.04\); \} 100% \{ transform: scale\(1\); \} \}/);
    expect(css).toMatch(/\.doodle-stamp-press \{ transform-box: fill-box; transform-origin: center; animation: doodle-stamp-press 220ms/);
  });
});

describe('drawer connectors', () => {
  it('stagger 40ms per row, 300ms each', () => {
    render(<LanguageProvider><MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} /></LanguageProvider>);
    const connectors = screen.getAllByTestId('drawer-connector');
    expect(connectors.length).toBeGreaterThanOrEqual(2);
    connectors.forEach((c, i) => {
      expect(c).toHaveClass('doodle-connector-draw');
      expect(c.style.getPropertyValue('--connector-i')).toBe(String(i));
    });
    expect(css).toMatch(/\.doodle-connector-draw \{ animation: doodle-wipe-y 300ms [^;]*calc\(var\(--connector-i, 0\) \* 40ms\)/);
  });
});

describe('looping breathe under reduced motion', () => {
  it('stops both today-breathe loops', () => {
    expect(tailwind).toMatch(/"today-rule-breathe":\s+"today-rule-breathe 4s ease-in-out infinite"/);
    const reduce = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.plan-drop-sparkle-burst[\s\S]*?\n {2}\}\n/)![0];
    expect(reduce).toContain('.animate-today-rule-breathe');
    expect(reduce).toContain('.animate-today-label-breathe');
    expect(reduce).toMatch(/animation: none !important/);
  });
});
