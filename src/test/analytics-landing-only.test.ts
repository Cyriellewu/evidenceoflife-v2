import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(() => ({ insert: vi.fn() })) },
}));

async function load() {
  vi.resetModules();
  return import('@/lib/analytics');
}

const thirdPartyScripts = () =>
  Array.from(document.querySelectorAll('script')).filter(s =>
    /cdn\.amplitude\.com|googletagmanager\.com/.test(s.src),
  );

function fakeSdk() {
  return {
    init: vi.fn(),
    track: vi.fn(),
    setUserId: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    setOptOut: vi.fn(),
  };
}

describe('third-party analytics run on the landing page only', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_AMPLITUDE_API_KEY', 'amp-key');
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', 'G-TEST');
    thirdPartyScripts().forEach(s => s.remove());
    delete window.amplitude;
    delete window.sessionReplay;
    delete window.gtag;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    thirdPartyScripts().forEach(s => s.remove());
    delete window.amplitude;
    delete window.sessionReplay;
    delete window.gtag;
    document.body.classList.remove('amp-block');
    document.documentElement.removeAttribute('data-amp-mask');
  });

  it.each(['/app', '/demo-app', '/auth', '/auth/callback'])(
    'loads nothing and never starts replay when opened on %s',
    async path => {
      window.history.replaceState(null, '', path);
      const plugin = vi.fn();
      window.sessionReplay = { plugin };
      const a = await load();
      a.initAnalytics();
      a.trackEvent('task_created', { source: 'composer' });
      vi.advanceTimersByTime(1000);

      expect(thirdPartyScripts()).toHaveLength(0);
      expect(plugin).not.toHaveBeenCalled();
      expect(window.gtag).toBeUndefined();
      // Autocapture text is masked and replay blanked as a second line of defence.
      expect(document.body.classList.contains('amp-block')).toBe(true);
      expect(document.documentElement.hasAttribute('data-amp-mask')).toBe(true);
    },
  );

  it('loads GA + Amplitude with replay on the landing page', async () => {
    window.history.replaceState(null, '', '/');
    const a = await load();
    a.initAnalytics();
    expect(thirdPartyScripts().map(s => s.src)).toEqual([
      'https://www.googletagmanager.com/gtag/js?id=G-TEST',
      'https://cdn.amplitude.com/script/amp-key.js',
    ]);

    const sdk = fakeSdk();
    const plugin = vi.fn(() => 'replay-plugin');
    window.amplitude = sdk;
    window.sessionReplay = { plugin };
    vi.advanceTimersByTime(200);

    expect(plugin).toHaveBeenCalledWith({ sampleRate: 1 });
    expect(sdk.add).toHaveBeenCalledWith('replay-plugin');
    expect(sdk.init).toHaveBeenCalledWith('amp-key', undefined, expect.objectContaining({ autocapture: true }));
    expect(sdk.setOptOut).toHaveBeenLastCalledWith(false);
    expect(document.body.classList.contains('amp-block')).toBe(false);
  });

  it('stops replay and opts out when the visitor moves from the landing page into the app', async () => {
    window.history.replaceState(null, '', '/');
    const a = await load();
    a.initAnalytics();
    const sdk = fakeSdk();
    window.amplitude = sdk;
    window.sessionReplay = { plugin: vi.fn(() => 'replay-plugin') };
    vi.advanceTimersByTime(200);

    window.history.replaceState(null, '', '/demo-app');
    a.syncAnalyticsRoute('/demo-app');
    a.trackEvent('task_created');

    expect(sdk.remove).toHaveBeenCalledWith(a.SESSION_REPLAY_PLUGIN_NAME);
    expect(sdk.setOptOut).toHaveBeenLastCalledWith(true);
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(true);
    expect(sdk.track).not.toHaveBeenCalledWith('task_created', expect.anything());
    expect(document.body.classList.contains('amp-block')).toBe(true);
    expect(document.documentElement.hasAttribute('data-amp-mask')).toBe(true);
  });

  it('does not use the owner IDs on a self-hosted copy without VITE_* keys', async () => {
    vi.stubEnv('VITE_AMPLITUDE_API_KEY', '');
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', '');
    window.history.replaceState(null, '', '/');
    const a = await load();
    a.initAnalytics();
    expect(thirdPartyScripts()).toHaveLength(0);
  });
});
