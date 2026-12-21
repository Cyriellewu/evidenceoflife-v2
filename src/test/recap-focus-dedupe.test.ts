import { describe, expect, it } from 'vitest';
import { taskShownSeconds } from '@/components/views/today/todayHelpers';
import { mergeFocusSessionsIntoTasks } from '@/lib/focusSessionMerge';

// Recap used to drop a task's focus-session moment only when it sat inside the
// task's own timer span (`isDuplicateFocusSession`), so a session that ran
// longer than the slot the task was ticked on, or the session of a stopped open
// task, showed as a second entry. Today now folds sessions with the shared
// `mergeFocusSessionsIntoTasks` rule (see today-one-entry.test.tsx); these are
// the pure parts.
const task = {
  id: 't1',
  title: 'Integration round',
  timer_started_at: '2026-04-08T17:17:00.000Z',
  timer_ended_at: '2026-04-08T18:29:00.000Z',
  timer_seconds: 72 * 60,
};

describe('Recap folds a task\'s focus sessions into the task', () => {
  it('folds a tagged session even when it lies outside the task span', () => {
    const r = mergeFocusSessionsIntoTasks([task], [{
      id: 'm', tags: ['focus-session', 'todo-session:t1'], text: 'Integration round',
      timer_started_at: '2026-04-08T14:00:00.000Z', timer_ended_at: '2026-04-08T15:00:00.000Z', timer_seconds: 3600,
    }]);
    expect([...r.hiddenMomentIds]).toEqual(['m']);
  });

  it('folds an older untagged session matched by title (with a note), never a twin title', () => {
    const legacy = { id: 'm', tags: ['focus-session'], text: 'Integration round · wired the API', timer_started_at: '2026-04-08T17:20:00.000Z', timer_ended_at: '2026-04-08T18:00:00.000Z' };
    expect(mergeFocusSessionsIntoTasks([task], [legacy]).hiddenMomentIds.has('m')).toBe(true);
    expect(mergeFocusSessionsIntoTasks([task, { ...task, id: 't2' }], [legacy]).hiddenMomentIds.size).toBe(0);
  });

  it('keeps ordinary moments and sessions whose task is not shown', () => {
    const r = mergeFocusSessionsIntoTasks([task], [
      { id: 'a', tags: [], text: 'Integration round' },
      { id: 'b', tags: ['focus-session', 'todo-session:other'], text: 'Integration round', timer_started_at: '2026-04-08T17:20:00.000Z', timer_ended_at: '2026-04-08T18:00:00.000Z' },
    ]);
    expect(r.hiddenMomentIds.size).toBe(0);
  });
});

describe('taskShownSeconds', () => {
  it('is the banked time when nothing is folded', () => {
    expect(taskShownSeconds(task)).toBe(72 * 60);
  });

  it('is the longer of the own span and the folded sessions', () => {
    // dropped on a 30m slot after a 90m session: 1h 30m, not 30m
    expect(taskShownSeconds({ ...task, timer_seconds: 1800 }, 5400)).toBe(5400);
    expect(taskShownSeconds(task, 600)).toBe(72 * 60);
  });

  it('a stopped open task (banked seconds, no span) shows only its sessions', () => {
    expect(taskShownSeconds({ timer_started_at: null, timer_ended_at: null, timer_seconds: 9000 }, 5400)).toBe(5400);
  });
});
