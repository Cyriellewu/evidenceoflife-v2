import { beforeEach, describe, expect, it, vi } from 'vitest';

const trackEvent = vi.fn();
vi.mock('@/lib/analytics', () => ({ trackEvent: (...a: unknown[]) => trackEvent(...a) }));

import {
  isCoreLoopComplete,
  markCoreLoopSignal,
  minutesBucket,
  trackPlanScheduled,
  trackRecapViewed,
  trackTimerCompleted,
} from '@/lib/coreLoop';

const day1 = new Date(2026, 5, 1, 10, 0);
const day2 = new Date(2026, 5, 2, 10, 0);
const names = () => trackEvent.mock.calls.map(c => c[0]);

beforeEach(() => {
  trackEvent.mockClear();
  window.localStorage.clear();
});

describe('minutesBucket', () => {
  it('buckets at the boundaries', () => {
    expect(minutesBucket(0)).toBe('<5');
    expect(minutesBucket(299)).toBe('<5');
    expect(minutesBucket(300)).toBe('5-25');
    expect(minutesBucket(25 * 60 - 1)).toBe('5-25');
    expect(minutesBucket(25 * 60)).toBe('25-60');
    expect(minutesBucket(60 * 60)).toBe('60+');
    expect(minutesBucket(NaN)).toBe('<5');
  });
});

describe('isCoreLoopComplete', () => {
  it('needs plan, timer and (moment or recap)', () => {
    expect(isCoreLoopComplete({ planned: true, timer: true })).toBe(false);
    expect(isCoreLoopComplete({ planned: true, timer: true, moment: true })).toBe(true);
    expect(isCoreLoopComplete({ planned: true, timer: true, recap: true })).toBe(true);
    expect(isCoreLoopComplete({ timer: true, recap: true })).toBe(false);
  });
});

describe('recap_viewed', () => {
  it('fires once per user per day', () => {
    trackRecapViewed('u1', day1);
    trackRecapViewed('u1', day1);
    expect(names().filter(n => n === 'recap_viewed')).toHaveLength(1);
    trackRecapViewed('u1', day2);
    trackRecapViewed('u2', day2);
    expect(names().filter(n => n === 'recap_viewed')).toHaveLength(3);
  });
});

describe('core_loop_completed', () => {
  it('fires once per user per day after all signals', () => {
    trackPlanScheduled('u1', undefined, day1);
    trackTimerCompleted('u1', 'complete', 1800, day1);
    expect(names()).not.toContain('core_loop_completed');
    trackRecapViewed('u1', day1);
    expect(names().filter(n => n === 'core_loop_completed')).toHaveLength(1);
    markCoreLoopSignal('u1', 'moment', day1);
    expect(names().filter(n => n === 'core_loop_completed')).toHaveLength(1);
  });
  it('is keyed per day and per user', () => {
    trackPlanScheduled('u1', undefined, day1);
    trackTimerCompleted('u1', 'save_continue', 600, day1);
    markCoreLoopSignal('u1', 'moment', day2);
    markCoreLoopSignal('u2', 'moment', day1);
    expect(names()).not.toContain('core_loop_completed');
  });
  it('sends only bucketed properties on timer_completed', () => {
    trackTimerCompleted('u1', 'auto_stop_forgotten', 7200, day1);
    expect(trackEvent).toHaveBeenCalledWith('timer_completed', { source: 'auto_stop_forgotten', minutes: '60+' });
  });
});
