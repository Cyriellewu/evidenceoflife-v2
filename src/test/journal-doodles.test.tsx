import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/hooks/useLanguage';
import { DOODLE_IDS, DOODLE_REGISTRY, Doodle, DoodleSleepingCat } from '@/components/doodles';
import { PlanUpcomingGlance } from '@/components/views/PlanUpcomingGlance';
import { DayBar } from '@/components/profile/DayBar';
import { WeekAgenda } from '@/components/Calendar/WeekAgenda';

vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));

// Tape, tack, sticky note and postmark keep their own inks; the rest is pure currentColor.
const STICKERS = ['dd-34', 'dd-35', 'dd-36', 'dd-37', 'dd-39'];
const APPROVED = Array.from({ length: 39 }, (_, i) => `dd-${String(i + 1).padStart(2, '0')}`);

describe('the owner-approved doodle set', () => {
  it('exports exactly dd-01..dd-39, and no daisy (dd-40 was rejected)', () => {
    expect([...DOODLE_IDS].sort()).toEqual(APPROVED);
    expect(DOODLE_IDS).not.toContain('dd-40');
    expect(Object.values(DOODLE_REGISTRY).some(d => /daisy/i.test(d.name))).toBe(false);
  });

  it.each(APPROVED)('%s renders a decorative svg that takes a className', id => {
    const { container, unmount } = render(<Doodle id={id as (typeof DOODLE_IDS)[number]} className="probe" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-doodle', id);
    expect(svg.getAttribute('class')).toContain('probe');
    // Only the postmark carries its own dusty-blue ink; every other drawing follows the text colour.
    if (id !== 'dd-39') expect(svg.outerHTML).toContain('currentColor');
    if (!STICKERS.includes(id)) expect(svg.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    unmount();
  });

  it('size sets the height and keeps the artwork aspect ratio', () => {
    const { container } = render(<DoodleSleepingCat size={24} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('height')).toBe('24');
    expect(Number(svg.getAttribute('width'))).toBeCloseTo(32);
  });
});

describe('doodles wired into the app', () => {
  it('the Plan shortcuts use the thumbtack for the must-dos and the rice ball for what to eat', () => {
    render(
      <LanguageProvider>
        <PlanUpcomingGlance items={[]} now={new Date(2026, 3, 8)} upcomingLabel="Upcoming" foodLabel="What to eat" onViewDues={() => {}} onOpenFood={() => {}} />
      </LanguageProvider>,
    );
    const entries = screen.getByTestId('plan-shortcuts');
    expect(entries.querySelector('[data-doodle="dd-37"]')).not.toBeNull();
    expect(entries.querySelector('[data-doodle="dd-14"]')).not.toBeNull();
  });

  it('the wake and bedtime handles are the sunrise and the sleepy zzz', () => {
    render(<DayBar wake={{ hour: 7, minute: 0 }} bedtime={{ hour: 23, minute: 0 }} zh={false} onWakeChange={() => {}} onBedtimeChange={() => {}} />);
    expect(screen.getByTestId('day-handle-wake').querySelector('[data-doodle="dd-02"]')).not.toBeNull();
    expect(screen.getByTestId('day-handle-bedtime').querySelector('[data-doodle="dd-03"]')).not.toBeNull();
  });

  it('the week agenda separates days with a short wavy divider, not a full-width rule', () => {
    const days = Array.from({ length: 3 }, (_, i) => new Date(2026, 3, 6 + i));
    render(<LanguageProvider><WeekAgenda days={days} eventsByDay={new Map()} onSelect={() => {}} /></LanguageProvider>);
    const sections = screen.getAllByTestId('week-agenda-day');
    expect(sections[0].querySelector('[data-doodle="dd-26"]')).toBeNull();
    expect(sections[1].querySelector('[data-doodle="dd-26"]')).not.toBeNull();
    expect(sections[2].querySelector('[data-doodle="dd-26"]')).not.toBeNull();
    for (const s of sections) expect(s.className).not.toContain('border-t');
  });
});
