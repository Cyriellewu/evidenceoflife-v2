import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LanguageProvider } from '@/hooks/useLanguage';

const DATE = '2026-06-10';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DATE}T15:00:00`));
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

const renderTimeline = () => render(
  <LanguageProvider>
    <PlanTimelineView todos={[]} moments={[]} importedEvents={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>,
);

describe('the timeline is written on the dot-grid page, not boxed on it', () => {
  it('draws no panel: the scroller, hour rail and content column have no fill or border', () => {
    const { container } = renderTimeline();
    const scroller = container.querySelector('[data-plan-timeline="true"] .overflow-y-auto') as HTMLElement;
    expect(scroller).toBeTruthy();
    const rail = scroller.children[0] as HTMLElement;
    const content = scroller.children[1] as HTMLElement;
    for (const el of [scroller, rail, content]) {
      expect(el.style.backgroundColor).toBe('');
      expect(el.className).not.toMatch(/\bbg-|\bborder\b|border-[rltb]\b|rounded|shadow/);
    }
    expect(rail.className).not.toMatch(/border-r/);
  });

  it('the scroller edge fades into the page instead of cutting off', () => {
    const { container } = renderTimeline();
    const scroller = container.querySelector('[data-plan-timeline="true"] .overflow-y-auto') as HTMLElement;
    expect(scroller.getAttribute('style')).toMatch(/mask-image/);
  });

  it('one hand-drawn margin rule with an hour tick replaces the straight spine', () => {
    const { container } = renderTimeline();
    const rule = container.querySelector('[data-testid="timeline-margin-rule"]')!;
    expect(rule).toBeTruthy();
    const paths = rule.querySelectorAll('path');
    expect(paths[0].getAttribute('d')).toMatch(/Q/);
    // one "M" per hour tick, plus the rule itself
    expect((paths[1].getAttribute('d')!.match(/M/g) ?? []).length).toBeGreaterThan(20);
  });

  it('hour and half-hour lines are pencilled and fade out before the right edge', () => {
    const { container } = renderTimeline();
    const lines = container.querySelectorAll('[data-testid="timeline-hour-line"], [data-testid="timeline-half-hour-line"]');
    expect(lines.length).toBeGreaterThan(20);
    for (const l of Array.from(lines)) expect(l.getAttribute('style') ?? '').toMatch(/mask-image/);
  });

  it('the Day timeline pane drops the frame at every width and carries the dot grid', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const m = css.match(/(^|\n)\[data-today-pane\]:has\(> \[data-plan-timeline\]\)\s*\{([^}]*)\}/);
    expect(m, 'rule must not be wrapped in a max-width media query').toBeTruthy();
    expect(m![2]).toMatch(/radial-gradient\(hsl\(var\(--foreground\)/);
    expect(m![2]).toMatch(/border-radius: 0/);
    expect(m![2]).toMatch(/box-shadow: none/);
  });
});
