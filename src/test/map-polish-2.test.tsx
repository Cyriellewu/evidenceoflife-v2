import { render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/hooks/useLanguage';
import { photoMarkerHtml, MAP_PIN_COLOR, MAP_FRAME_COLOR } from '@/lib/photoMarker';
import { fallbackClusterName, gazetteerCityName, loadGazetteer } from '@/lib/placeGeo';
import { stopPinWidth } from '@/components/views/DayRouteSheet';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
import { MobileNavChrome } from '@/components/MobileNavChrome';

const bar = (tab: 'map' | 'today' | 'calendar', center?: React.ReactNode) => {
  const { container } = render(
    <LanguageProvider>
      <MobileNavChrome open={false} onOpenChange={vi.fn()} activeTab={tab} onTabChange={vi.fn()} centerSlot={center} />
    </LanguageProvider>,
  );
  return container.querySelector('[data-testid="mobile-top-bar"]') as HTMLElement | null;
};

describe('Map top bar', () => {
  it('keeps the bar on the Map: it carries the keyboard menu button, and its fixed row never collapses', () => {
    const el = bar('map')!;
    expect(el.className).not.toContain('mobile-nav-center:empty');
    expect(el.querySelector('[data-testid="mobile-menu-button"]')?.textContent).toBe('Open menu');
    expect(el.className).toContain('pt-[env(safe-area-inset-top)]');
  });
  it('is untouched on other tabs', () => {
    expect(bar('calendar')!.className).not.toContain('mobile-nav-center:empty');
  });
});

describe('photo marker palette', () => {
  const html = photoMarkerHtml('https://x.test/a.jpg', MAP_PIN_COLOR, false, 'Cafe');
  it('uses a neutral paper frame and a gold dot, never an accent/purple outline', () => {
    expect(html).toContain(`stroke="${MAP_FRAME_COLOR}"`);
    expect(html).toContain('data-marker-dot');
    expect(html).toContain(`fill="${MAP_PIN_COLOR}"`);
    expect(html).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect((html.match(/<path /g) ?? []).length).toBe(2);
  });
  it('selected markers frame in the gold accent', () => {
    const sel = photoMarkerHtml('https://x.test/a.jpg', MAP_PIN_COLOR, true, 'Cafe');
    expect(sel).toContain(`stroke="${MAP_PIN_COLOR}"`);
  });
  it('day-route stop badges stay readable', () => {
    expect(stopPinWidth('2')).toBeGreaterThanOrEqual(24);
  });
});

describe('city naming never says "Unnamed city"', () => {
  beforeAll(async () => { await loadGazetteer(); });
  it('names a cluster 100+ km from any city by the nearest gazetteer city', () => {
    const lat = 39.5, lng = -118.6; // empty Nevada desert
    expect(gazetteerCityName(lat, lng)).toBe('');
    const name = fallbackClusterName([], { lat, lng }, 'en');
    expect(name).toBeTruthy();
    expect(name).not.toMatch(/unnamed|未命名/i);
  });
  it('falls back to coordinates in open ocean, in both languages', () => {
    for (const lang of ['en', 'zh']) {
      expect(fallbackClusterName([], { lat: -45, lng: -140 }, lang)).toBe('45.0°S 140.0°W');
    }
  });
});
