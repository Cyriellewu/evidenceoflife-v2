import { describe, it, expect } from 'vitest';
import {
  mapAssistantItem, parseDemoInput, planLogDone, localTimeToISO, clampDoneMinutes,
  type SmartInputResult,
} from '@/lib/assistantActions';

// 2026-12-12 14:00 local
const now = new Date(2026, 11, 12, 14, 0, 0).getTime();
const today = '2026-12-12';
const base = { tags: [] as string[] };
const ctx = (text: string, selectedDate = today) => ({ text, selectedDate, nowMs: now });

describe('mapAssistantItem', () => {
  it('done with a duration and no start becomes a completed block ending now', () => {
    const r: SmartInputResult = { ...base, type: 'recap', title: '写报告', duration_minutes: 120 };
    const a = mapAssistantItem(r, ctx('写报告'));
    expect(a.kind).toBe('todo');
    if (a.kind !== 'todo') return;
    expect(a.options).toMatchObject({
      timer_started_at: new Date(now - 120 * 60_000).toISOString(),
      timer_ended_at: new Date(now).toISOString(),
      timer_seconds: 7200,
      is_completed: true,
    });
    expect(a.segment).toBe('afternoon'); // block starts 12:00
  });

  it('done with a parsed start time converts local wall-clock to ISO', () => {
    const r: SmartInputResult = { ...base, type: 'recap', title: 'gym', start_time: '09:00', duration_minutes: 60 };
    const a = mapAssistantItem(r, ctx('gym'));
    if (a.kind !== 'todo') throw new Error('expected todo');
    expect(a.options?.timer_started_at).toBe(localTimeToISO(today, '09:00'));
    expect(a.options?.timer_ended_at).toBe(localTimeToISO(today, '10:00'));
  });

  it('done with start+end and no duration derives the duration', () => {
    const r: SmartInputResult = { ...base, type: 'recap', title: 'x', start_time: '09:00', end_time: '10:30' };
    const a = mapAssistantItem(r, ctx('x'));
    if (a.kind !== 'todo') throw new Error('expected todo');
    expect(a.options?.timer_seconds).toBe(90 * 60);
  });

  it('rejects a done block that starts or ends in the future', () => {
    const start = mapAssistantItem({ ...base, type: 'recap', title: 'x', start_time: '16:00', duration_minutes: 30 }, ctx('x'));
    expect(start).toEqual({ kind: 'rejected', reason: 'start_in_future' });
    const end = mapAssistantItem({ ...base, type: 'recap', title: 'x', start_time: '13:30', duration_minutes: 120 }, ctx('x'));
    expect(end).toEqual({ kind: 'rejected', reason: 'end_in_future' });
  });

  it('clamps duration to 5..480 minutes', () => {
    expect(clampDoneMinutes(1)).toBe(5);
    expect(clampDoneMinutes(9999)).toBe(480);
    const a = mapAssistantItem({ ...base, type: 'recap', title: 'x', duration_minutes: 2000 }, ctx('x'));
    if (a.kind !== 'todo') throw new Error('expected todo');
    expect(a.options?.timer_seconds).toBe(480 * 60);
  });

  it('recap without a duration stays a moment', () => {
    const a = mapAssistantItem({ ...base, type: 'recap', title: 'Nice walk', emoji: '🚶', tags: ['walk'] }, ctx('Nice walk'));
    expect(a).toEqual({ kind: 'moment', text: 'Nice walk', emoji: '🚶', tags: ['walk'] });
  });

  it('scheduled plan carries plan_started_at/plan_ended_at (default 30 min)', () => {
    const a = mapAssistantItem({ ...base, type: 'plan', title: '开会', start_time: '15:00', time_segment: 'anytime' }, ctx('开会'));
    if (a.kind !== 'todo') throw new Error('expected todo');
    expect(a.segment).toBe('afternoon');
    expect(a.options).toEqual({
      plan_started_at: localTimeToISO(today, '15:00'),
      plan_ended_at: localTimeToISO(today, '15:30'),
    });
  });

  it('plain todo has no options; due is passed through', () => {
    expect(mapAssistantItem({ ...base, type: 'plan', title: '买鱼油', time_segment: 'evening' }, ctx('买鱼油')))
      .toEqual({ kind: 'todo', title: '买鱼油', segment: 'evening' });
    expect(mapAssistantItem({ ...base, type: 'due', title: 'tax', due_date: '2026-12-20T09:00', is_habit: false }, ctx('tax')))
      .toEqual({ kind: 'due', title: 'tax', dueDate: '2026-12-20T09:00', isHabit: false });
  });
});

describe('planLogDone port', () => {
  it('rejects too far back and zero length', () => {
    expect(planLogDone({ startedAtMs: now - 31 * 86_400_000, durationMinutes: 30, nowMs: now })).toEqual({ ok: false, error: 'too_far_back' });
    expect(planLogDone({ startedAtMs: now - 1000, nowMs: now })).toEqual({ ok: false, error: 'need_end_or_duration' });
  });
});

describe('parseDemoInput', () => {
  it('splits the zh example into done, scheduled and todo', () => {
    const items = parseDemoInput('刚写了两小时报告，明天下午3点开会，买鱼油', { selectedDate: today });
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ type: 'recap', title: '写报告', duration_minutes: 120 });
    expect(items[1]).toMatchObject({ type: 'due', title: '开会', start_time: '15:00', due_date: '2026-12-13T15:00' });
    expect(items[2]).toMatchObject({ type: 'plan', title: '买鱼油', time_segment: 'anytime' });
  });

  it('handles the english equivalents', () => {
    const items = parseDemoInput('just wrote the report for 2 hours; tomorrow 3pm meeting; buy fish oil', { selectedDate: today });
    expect(items[0]).toMatchObject({ type: 'recap', duration_minutes: 120 });
    expect(items[1]).toMatchObject({ type: 'due', start_time: '15:00', due_date: '2026-12-13T15:00', title: 'meeting' });
    expect(items[2]).toMatchObject({ type: 'plan', title: 'buy fish oil' });
  });
});
