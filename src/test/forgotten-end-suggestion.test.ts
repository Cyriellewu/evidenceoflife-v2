import { describe, expect, it } from 'vitest';
import { suggestForgottenEnd } from '@/lib/focusTimer';

const DEFAULT = 25 * 60;
const at = (s: string) => new Date(s).getTime();

describe('suggestForgottenEnd', () => {
  it('same day: suggests now, never start + 25m (a long real session must not be shortened)', () => {
    const startedAt = at('2026-11-29T13:44:38');
    const now = at('2026-11-29T18:11:00');
    const end = suggestForgottenEnd({ startedAt, now, planEndedAtISO: null, defaultSessionSec: DEFAULT });
    expect(end.getTime()).toBe(now);
  });

  it('same day: ignores an earlier planned end too', () => {
    const startedAt = at('2026-11-29T09:00:00');
    const now = at('2026-11-29T14:00:00');
    const end = suggestForgottenEnd({ startedAt, now, planEndedAtISO: new Date(at('2026-11-29T10:00:00')).toISOString(), defaultSessionSec: DEFAULT });
    expect(end.getTime()).toBe(now);
  });

  it('crossed midnight: uses the planned end on the start day', () => {
    const startedAt = at('2026-11-28T21:00:00');
    const plan = new Date(at('2026-11-28T22:30:00')).toISOString();
    const end = suggestForgottenEnd({ startedAt, now: at('2026-11-29T08:00:00'), planEndedAtISO: plan, defaultSessionSec: DEFAULT });
    expect(end.toISOString()).toBe(plan);
  });

  it('crossed midnight without a usable plan: start + default session', () => {
    const startedAt = at('2026-11-28T21:00:00');
    const end = suggestForgottenEnd({ startedAt, now: at('2026-11-29T08:00:00'), planEndedAtISO: null, defaultSessionSec: DEFAULT });
    expect(end.getTime()).toBe(startedAt + DEFAULT * 1000);
  });
});
