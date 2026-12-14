import { describe, expect, it } from 'vitest';
import { isDuplicateFocusSession } from '@/components/views/today/todayHelpers';

const task = {
  id: 't1',
  title: 'Integration round',
  timer_started_at: '2026-04-08T17:17:00.000Z',
  timer_ended_at: '2026-04-08T18:29:00.000Z',
};

describe('Recap drops a focus-session moment that duplicates its task', () => {
  it('drops a tagged session inside the task span', () => {
    expect(isDuplicateFocusSession({
      tags: ['focus-session', 'todo-session:t1'], text: 'Integration round',
      timer_started_at: '2026-04-08T17:17:30.000Z', timer_ended_at: '2026-04-08T18:29:00.000Z',
    }, [task])).toBe(true);
  });

  it('drops an older untagged session matched by title (with a note)', () => {
    expect(isDuplicateFocusSession({
      tags: ['focus-session'], text: 'Integration round · wired the API',
      timer_started_at: '2026-04-08T17:20:00.000Z', timer_ended_at: '2026-04-08T18:00:00.000Z',
    }, [task])).toBe(true);
  });

  it('keeps an earlier banked session outside the task span', () => {
    expect(isDuplicateFocusSession({
      tags: ['focus-session', 'todo-session:t1'], text: 'Integration round',
      timer_started_at: '2026-04-08T14:00:00.000Z', timer_ended_at: '2026-04-08T15:00:00.000Z',
    }, [task])).toBe(false);
  });

  it('keeps ordinary moments and sessions whose task is not shown', () => {
    expect(isDuplicateFocusSession({ tags: [], text: 'Integration round', createdAt: '2026-04-08T17:30:00.000Z' }, [task])).toBe(false);
    expect(isDuplicateFocusSession({
      tags: ['focus-session', 'todo-session:other'], text: 'Integration round',
      timer_started_at: '2026-04-08T17:20:00.000Z', timer_ended_at: '2026-04-08T18:00:00.000Z',
    }, [task])).toBe(false);
  });

  it('does not guess when two tasks share the title', () => {
    expect(isDuplicateFocusSession({
      tags: ['focus-session'], text: 'Integration round',
      timer_started_at: '2026-04-08T17:20:00.000Z', timer_ended_at: '2026-04-08T18:00:00.000Z',
    }, [task, { ...task, id: 't2' }])).toBe(false);
  });
});
