import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(() => ({ insert })) },
}));

async function load() {
  vi.resetModules();
  return import('@/lib/analytics');
}

describe('trackEvent -> app_events', () => {
  beforeEach(() => {
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://real.supabase.co');
    window.localStorage.clear();
    window.history.replaceState(null, '', '/app');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('inserts a row with scrubbed props and no read-back', async () => {
    const { trackEvent, flushAppEvents } = await load();
    trackEvent('timer_completed', { source: 'complete', minutes: '25-60', dropped: undefined, bad: { a: 1 } as never });
    flushAppEvents();
    expect(insert).toHaveBeenCalledTimes(1);
    const rows = insert.mock.calls[0][0];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event: 'timer_completed',
      props: { source: 'complete', minutes: '25-60' },
      path: '/app',
    });
    expect(rows[0].props).not.toHaveProperty('dropped');
    expect(rows[0].props).not.toHaveProperty('bad');
    expect(rows[0]).not.toHaveProperty('user_id');
  });

  it('flushes after the debounce window', async () => {
    vi.useFakeTimers();
    const { trackEvent } = await load();
    trackEvent('recap_viewed');
    expect(insert).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('does nothing in the public demo', async () => {
    window.history.replaceState(null, '', '/demo-app');
    const { trackEvent, flushAppEvents } = await load();
    trackEvent('landing_page_view');
    flushAppEvents();
    expect(insert).not.toHaveBeenCalled();
  });

  it('does nothing against the example host', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    const { trackEvent, flushAppEvents } = await load();
    trackEvent('recap_viewed');
    flushAppEvents();
    expect(insert).not.toHaveBeenCalled();
  });

  it('never throws when the insert rejects or throws', async () => {
    insert.mockRejectedValue(new Error('network'));
    const { trackEvent, flushAppEvents } = await load();
    expect(() => {
      trackEvent('recap_viewed');
      flushAppEvents();
    }).not.toThrow();
    insert.mockImplementation(() => {
      throw new Error('sync');
    });
    expect(() => {
      trackEvent('recap_viewed');
      flushAppEvents();
    }).not.toThrow();
    await Promise.resolve();
  });
});
