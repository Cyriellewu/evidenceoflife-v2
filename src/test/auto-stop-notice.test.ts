import { beforeEach, describe, expect, it } from 'vitest';
import { getAutoStopNotice, saveAutoStopNotice } from '@/lib/autoStopNotice';

const END = '2026-12-24T00:19:49.000Z';
const stopped = { id: 't1', timer_started_at: null, timer_ended_at: '2026-12-24T00:19:49Z', is_completed: false };

beforeEach(() => localStorage.clear());

describe('autoStopNotice', () => {
  it('matches the stop the guard wrote, even when the stored end is formatted differently', () => {
    saveAutoStopNotice('t1', { endISO: END, sessionSec: 28800 });
    expect(getAutoStopNotice(stopped)).toEqual({ endISO: END, sessionSec: 28800 });
  });

  it('retires once the task is timing again, done, or re-timed', () => {
    saveAutoStopNotice('t1', { endISO: END, sessionSec: 28800 });
    expect(getAutoStopNotice({ ...stopped, timer_started_at: '2026-12-24T03:00:00Z', timer_ended_at: null })).toBeNull();
    expect(getAutoStopNotice({ ...stopped, is_completed: true })).toBeNull();
    expect(getAutoStopNotice({ ...stopped, timer_ended_at: '2026-12-24T05:00:00Z' })).toBeNull();
  });

  it('drops notes older than two weeks when saving a new one', () => {
    saveAutoStopNotice('old', { endISO: '2026-11-01T00:00:00Z', sessionSec: 60 }, Date.parse('2026-11-01T01:00:00Z'));
    saveAutoStopNotice('t1', { endISO: END, sessionSec: 28800 }, Date.parse(END));
    expect(getAutoStopNotice({ ...stopped, id: 'old', timer_ended_at: '2026-11-01T00:00:00Z' })).toBeNull();
    expect(getAutoStopNotice(stopped)).not.toBeNull();
  });
});
