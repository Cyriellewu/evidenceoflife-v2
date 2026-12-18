import { describe, it, expect } from 'vitest';
import {
  parseVoicePlan, planHasSignal, looksLikeQuestionOrEdit, withDuration, withEnd, zhNum, enNum,
} from '@/lib/voicePlan';
import { mapAssistantItem } from '@/lib/assistantActions';

// Saturday 2026-12-12 14:30 local
const now = new Date(2026, 11, 12, 14, 30, 0);
const today = '2026-12-12';
const parse = (t: string, selectedDate = today, at: Date = now) => parseVoicePlan(t, { now: at, selectedDate });
const one = (t: string) => {
  const r = parse(t);
  expect(r).toHaveLength(1);
  return r[0];
};

describe('number helpers', () => {
  it('parses Chinese numerals', () => {
    expect(zhNum('三')).toBe(3);
    expect(zhNum('两')).toBe(2);
    expect(zhNum('十')).toBe(10);
    expect(zhNum('十五')).toBe(15);
    expect(zhNum('二十五')).toBe(25);
    expect(zhNum('一百二十')).toBe(120);
    expect(zhNum('2.5')).toBe(2.5);
    expect(zhNum('abc')).toBeNaN();
  });
  it('parses English numbers', () => {
    expect(enNum('two')).toBe(2);
    expect(enNum('forty-five')).toBe(45);
    expect(enNum('forty five')).toBe(45);
    expect(enNum('an')).toBe(1);
    expect(enNum('a couple of')).toBe(2);
    expect(enNum('1.5')).toBe(1.5);
    expect(enNum('nonsense')).toBeNaN();
  });
});

describe('durations', () => {
  it.each([
    ['write report for 2 hours', 120],
    ['write report for 45 min', 45],
    ['write report 45 minutes', 45],
    ['write report for an hour', 60],
    ['write report for half an hour', 30],
    ['write report for 1.5 hours', 90],
    ['write report for an hour and a half', 90],
    ['write report for 2 hours and 15 minutes', 135],
    ['write report for 1h30', 90],
    ['write report for two hours', 120],
    ['write report for forty five minutes', 45],
    ['write report for a couple of hours', 120],
    ['写报告两小时', 120],
    ['写报告半小时', 30],
    ['写报告半个小时', 30],
    ['写报告45分钟', 45],
    ['写报告一个半小时', 90],
    ['写报告两个半小时', 150],
    ['写报告一小时三十分钟', 90],
    ['写报告两小时半', 150],
    ['写报告十五分钟', 15],
    ['写报告花了三个小时', 180],
    ['写报告一刻钟', 15],
  ])('%s -> %d minutes', (text, mins) => {
    expect(one(text).duration_minutes).toBe(mins);
  });

  it('keeps the duration out of the title', () => {
    expect(one('write report for 2 hours').title).toBe('write report');
    expect(one('写报告两小时').title).toBe('写报告');
    expect(one('写报告花了三个小时').title).toBe('写报告');
  });
});

describe('clock times for to-dos', () => {
  it.each([
    ['meeting at 3pm', '15:00'],
    ['meeting at 3 pm', '15:00'],
    ['meeting at 3:30pm', '15:30'],
    ['meeting at 3 p.m.', '15:00'],
    ['meeting 9am', '09:00'],
    ['meeting at 12pm', '12:00'],
    ['meeting at 12am', '00:00'],
    ['meeting at 15:30', '15:30'],
    ['meeting at 09:30', '09:30'],
    ['meeting at 17', '17:00'],
    ['meeting at noon', '12:00'],
    ['meeting at three pm', '15:00'],
    ['meeting at 5 o\'clock', '17:00'],
    ['下午三点开会', '15:00'],
    ['下午3点开会', '15:00'],
    ['下午三点半开会', '15:30'],
    ['下午三点一刻开会', '15:15'],
    ['晚上八点十五分开会', '20:15'],
    ['晚上8点15开会', '20:15'],
    ['上午九点开会', '09:00'],
    ['早上9:30开会', '09:30'],
    ['中午十二点开会', '12:00'],
    ['中午一点开会', '13:00'],
    ['凌晨两点开会', '02:00'],
    ['15点开会', '15:00'],
    ['十五点开会', '15:00'],
    ['五点整开会', '17:00'],
    ['晚上十二点开会', '00:00'],
  ])('%s -> %s', (text, hhmm) => {
    expect(one(text).start_time).toBe(hhmm);
  });

  it('keeps the task and drops the time words', () => {
    expect(one('meeting at 3pm').title).toBe('meeting');
    expect(one('下午三点半开会').title).toBe('开会');
    expect(one('在下午三点的会议').title).toBe('会议');
    expect(one('晚上8点15开会').title).toBe('开会');
  });

  it('a clock time gives a to-do a 30 minute default duration and its segment', () => {
    const r = one('meeting at 3pm');
    expect(r).toMatchObject({ type: 'plan', time_segment: 'afternoon', duration_minutes: 30 });
  });

  it('uses a spoken duration over the default', () => {
    expect(one('meeting at 3pm for 2 hours')).toMatchObject({ start_time: '15:00', duration_minutes: 120, title: 'meeting' });
    expect(one('下午三点开会一个半小时')).toMatchObject({ start_time: '15:00', duration_minutes: 90, title: '开会' });
  });

  it('resolves a bare "at 3" to the next occurrence for a plan', () => {
    expect(one('meeting at 3').start_time).toBe('15:00'); // now is 14:30
    expect(one('meeting at 9').start_time).toBe('21:00'); // 09:00 passed, next is 21:00
    expect(one('meeting at 9:45').start_time).toBe('21:45');
  });

  it('resolves a bare hour on another day by typical daytime', () => {
    expect(parse('meeting at 3', '2026-12-20')[0].start_time).toBe('15:00');
    expect(parse('meeting at 9', '2026-12-20')[0].start_time).toBe('09:00');
  });

  it('does not read "a little" (一点) or counts as a clock', () => {
    expect(one('买一点水果').start_time).toBeUndefined();
    expect(one('buy 3 apples at the store').start_time).toBeUndefined();
    expect(one('buy at 3 locations').title).toBeTruthy();
  });

  it('strips dangling connectors fast on adversarial input', () => {
    const evil = 'call mom' + '\t at'.repeat(5000) + '!';
    const t0 = Date.now();
    expect(one(evil).title).toBe('call mom');
    expect(Date.now() - t0).toBeLessThan(500);
    expect(one('meet Sam at').title).toBe('meet Sam');
  });

  it('a bare 一点 with a period or 钟 is 1 o clock', () => {
    expect(one('下午一点开会').start_time).toBe('13:00');
    expect(one('一点钟开会').start_time).toBe('13:00');
  });
});

describe('periods of the day', () => {
  it.each([
    ['tonight read a book', 'evening'],
    ['this evening read a book', 'evening'],
    ['this morning plan the week', 'morning'],
    ['in the afternoon call mom', 'afternoon'],
    ['今晚看书', 'evening'],
    ['早上跑步', 'morning'],
    ['上午整理文件', 'morning'],
    ['下午回邮件', 'afternoon'],
    ['中午吃饭', 'afternoon'],
    ['晚上读书', 'evening'],
  ])('%s -> %s', (text, seg) => {
    expect(one(text).time_segment).toBe(seg);
  });

  it('places a segment-only item at a default time and strips the word', () => {
    const r = parse('this morning plan the week', today, new Date(2026, 11, 12, 7, 0))[0];
    expect(r).toMatchObject({ title: 'plan the week', time_segment: 'morning', start_time: '09:00', duration_minutes: 30 });
    expect(parse('早上跑步', today, new Date(2026, 11, 12, 6, 0))[0].title).toBe('跑步');
  });

  it('starts a current-segment item at the next quarter hour instead of the past', () => {
    // 14:30 is already afternoon; default 14:00 is past
    expect(one('下午回邮件').start_time).toBe('14:30');
    expect(parse('下午回邮件', today, new Date(2026, 11, 12, 14, 31))[0].start_time).toBe('14:45');
  });

  it('stacks several items of one segment one after another', () => {
    const r = parse('晚上读书，晚上洗衣服，晚上写日记');
    expect(r.map(i => i.start_time)).toEqual(['19:00', '19:30', '20:00']);
  });

  it('a spoken clock beats a period word', () => {
    expect(one('晚上8点开会')).toMatchObject({ start_time: '20:00', time_segment: 'evening' });
  });

  it('leaves an item with no time words untimed in anytime', () => {
    expect(one('buy fish oil')).toMatchObject({ type: 'plan', title: 'buy fish oil', time_segment: 'anytime' });
    expect(one('买鱼油').start_time).toBeUndefined();
  });
});

describe('already done', () => {
  it('"two hours ago, wrote the report" lands two hours back, as done', () => {
    const r = one('done two hours ago, wrote the report');
    expect(r).toMatchObject({ type: 'recap', title: 'wrote the report', start_time: '12:30', duration_minutes: 30 });
  });
  it('relative past in Chinese', () => {
    expect(one('两小时前写了报告')).toMatchObject({ type: 'recap', title: '写报告', start_time: '12:30' });
    expect(one('半小时前开了会')).toMatchObject({ type: 'recap', start_time: '14:00', duration_minutes: 30 });
    expect(one('四十分钟前跑步')).toMatchObject({ type: 'recap', start_time: '13:50', duration_minutes: 30 });
    expect(one('一个半小时前吃饭')).toMatchObject({ type: 'recap', start_time: '13:00' });
  });
  it('relative past in English', () => {
    expect(one('I wrote the report 2 hours ago')).toMatchObject({ type: 'recap', start_time: '12:30' });
    expect(one('did laundry an hour ago')).toMatchObject({ type: 'recap', start_time: '13:30' });
    expect(one('half an hour ago I called mom')).toMatchObject({ type: 'recap', start_time: '14:00' });
    expect(one('walked 90 minutes ago')).toMatchObject({ type: 'recap', start_time: '13:00' });
  });
  it('caps the default duration so the block ends by now', () => {
    expect(one('10 minutes ago I called mom')).toMatchObject({ type: 'recap', start_time: '14:20', duration_minutes: 10 });
    // "2 minutes ago": below the 5 minute minimum, so it starts 5 minutes back
    const r = one('called mom 2 minutes ago');
    expect(r.duration_minutes).toBe(5);
    expect(r.start_time).toBe('14:25');
  });
  it('"just" / 刚才 end now: a spoken duration is anchored backwards from now', () => {
    expect(one('刚写了两小时报告')).toMatchObject({ type: 'recap', title: '写报告', start_time: '12:30', duration_minutes: 120 });
    expect(one('just wrote the report for 2 hours')).toMatchObject({ type: 'recap', start_time: '12:30', duration_minutes: 120 });
    expect(one('刚才开了个会')).toMatchObject({ type: 'recap', start_time: '14:00', duration_minutes: 30 });
    expect(one('I just finished the report')).toMatchObject({ type: 'recap', start_time: '14:00', duration_minutes: 30 });
  });
  it('a spoken clock with a past verb is a done block starting then', () => {
    expect(one('I wrote the report at 10am')).toMatchObject({ type: 'recap', start_time: '10:00', duration_minutes: 30 });
    expect(one('早上九点开了会')).toMatchObject({ type: 'recap', start_time: '09:00' });
    expect(one('already finished the report at 9')).toMatchObject({ type: 'recap', start_time: '09:00' });
  });
  it('caps a done duration that would end in the future', () => {
    expect(one('wrote the report at 2pm for 2 hours')).toMatchObject({ start_time: '14:00', duration_minutes: 30 });
  });
  it('a said time later than now is kept as spoken (the write then refuses it)', () => {
    const r = one('I wrote the report at 5pm');
    expect(r.start_time).toBe('17:00');
    const a = mapAssistantItem(r, { text: r.title, selectedDate: today, nowMs: now.getTime() });
    expect(a.kind).toBe('rejected');
  });
  it('past-tense markers in both languages', () => {
    for (const t of ['done: cleaned the kitchen', 'already finished the slides', '搞定了报告', '写完了报告', '已经洗了衣服', 'I have read the paper']) {
      expect(one(t).type).toBe('recap');
    }
  });
  it('future cues beat a past verb', () => {
    expect(one('I will write the report at 4pm').type).toBe('plan');
  });
  it('only meaningful on today: another day keeps no start for a relative past', () => {
    const r = parse('2 hours ago I wrote the report', '2026-12-10')[0];
    expect(r.type).toBe('recap');
    expect(r.start_time).toBeUndefined();
  });
  it('a block that began before midnight starts at 00:00', () => {
    const early = new Date(2026, 11, 12, 1, 0);
    expect(parse('3 hours ago I wrote the report', today, early)[0].start_time).toBe('00:00');
  });
});

describe('future relative and tomorrow', () => {
  it('"in 2 hours" is a to-do at now + 2h', () => {
    expect(one('call mom in 2 hours')).toMatchObject({ type: 'plan', title: 'call mom', start_time: '16:30' });
    expect(one('两小时后开会')).toMatchObject({ type: 'plan', title: '开会', start_time: '16:30' });
    expect(one('30分钟后开会')).toMatchObject({ start_time: '15:00' });
  });
  it('tomorrow / 明天 become due items with a time', () => {
    expect(one('明天下午3点开会')).toMatchObject({ type: 'due', title: '开会', start_time: '15:00', due_date: '2026-12-13T15:00' });
    expect(one('tomorrow 3pm meeting')).toMatchObject({ type: 'due', title: 'meeting', due_date: '2026-12-13T15:00' });
    expect(one('明早交报告')).toMatchObject({ type: 'due', title: '交报告', due_date: '2026-12-13T09:00' });
    expect(one('明晚看电影')).toMatchObject({ type: 'due', due_date: '2026-12-13T19:00' });
    expect(one('submit the form tomorrow morning')).toMatchObject({ type: 'due', title: 'submit the form', due_date: '2026-12-13T09:00' });
    expect(one('buy milk tomorrow')).toMatchObject({ type: 'due', due_date: '2026-12-13T09:00' });
  });
  it('tomorrow is relative to the selected day', () => {
    expect(parse('明天开会', '2026-12-31')[0].due_date).toBe('2027-01-01T09:00');
  });
});

describe('splitting', () => {
  it('splits on commas, 、, ;, then / 然后 / and then', () => {
    expect(parse('买鱼油，交电费').map(i => i.title)).toEqual(['买鱼油', '交电费']);
    expect(parse('买鱼油、牛奶、鸡蛋').map(i => i.title)).toEqual(['买鱼油', '牛奶', '鸡蛋']);
    expect(parse('buy milk; call mom').map(i => i.title)).toEqual(['buy milk', 'call mom']);
    expect(parse('buy milk and then call mom').map(i => i.title)).toEqual(['buy milk', 'call mom']);
    expect(parse('buy milk then call mom').map(i => i.title)).toEqual(['buy milk', 'call mom']);
    expect(parse('先写报告然后开会').map(i => i.title)).toEqual(['先写报告', '开会']);
    expect(parse('写报告。开会！').map(i => i.title)).toEqual(['写报告', '开会']);
    expect(parse('buy milk. call mom.').map(i => i.title)).toEqual(['buy milk', 'call mom']);
  });
  it('does not split on "p.m." or decimals', () => {
    const r = parse('meeting at 3 p.m. then lunch at 1.5 hours');
    expect(r[0]).toMatchObject({ title: 'meeting', start_time: '15:00' });
  });
  it('does not split a word like "salt and pepper"', () => {
    expect(parse('buy salt and pepper').map(i => i.title)).toEqual(['buy salt and pepper']);
  });
  it('a time-only fragment attaches to the following task', () => {
    expect(one('下午三点，开会')).toMatchObject({ title: '开会', start_time: '15:00' });
    expect(one('tomorrow, 3pm meeting')).toMatchObject({ type: 'due', title: 'meeting', due_date: '2026-12-13T15:00' });
  });
  it('a time-only fragment after a task attaches to it', () => {
    expect(one('写报告，两小时')).toMatchObject({ title: '写报告', duration_minutes: 120 });
    expect(one('meeting, at 3pm')).toMatchObject({ title: 'meeting', start_time: '15:00' });
  });
  it('the whole owner example in Chinese', () => {
    const r = parse('刚才写了两小时报告，下午四点开会，然后晚上去健身一个小时，买鱼油');
    expect(r).toHaveLength(4);
    expect(r[0]).toMatchObject({ type: 'recap', title: '写报告', duration_minutes: 120 });
    expect(r[1]).toMatchObject({ type: 'plan', title: '开会', start_time: '16:00', duration_minutes: 30 });
    expect(r[2]).toMatchObject({ type: 'plan', title: '去健身', time_segment: 'evening', start_time: '19:00', duration_minutes: 60 });
    expect(r[3]).toMatchObject({ type: 'plan', title: '买鱼油', time_segment: 'anytime' });
    expect(r[3].start_time).toBeUndefined();
  });
  it('the whole owner example in English', () => {
    const r = parse('I wrote the report 2 hours ago, meeting at 4pm for an hour, then gym tonight, buy fish oil');
    expect(r).toHaveLength(4);
    expect(r[0]).toMatchObject({ type: 'recap', title: 'wrote the report', start_time: '12:30' });
    expect(r[1]).toMatchObject({ type: 'plan', title: 'meeting', start_time: '16:00', duration_minutes: 60 });
    expect(r[2]).toMatchObject({ type: 'plan', title: 'gym', time_segment: 'evening', start_time: '19:00' });
    expect(r[3]).toMatchObject({ type: 'plan', title: 'buy fish oil', time_segment: 'anytime' });
  });
});

describe('edge cases', () => {
  it('returns nothing for empty or punctuation-only input', () => {
    expect(parse('')).toEqual([]);
    expect(parse('   ')).toEqual([]);
    expect(parse('，。,.;')).toEqual([]);
  });
  it('leaves no original_text, so the sheet does not store the dictation as a detail note', () => {
    expect(one('下午三点开会').original_text).toBeUndefined();
  });
  it('strips filler lead-ins', () => {
    expect(one('remind me to call mom at 5pm').title).toBe('call mom');
    expect(one('I need to buy milk').title).toBe('buy milk');
    expect(one('我要买鱼油').title).toBe('买鱼油');
    expect(one('记得交电费').title).toBe('交电费');
  });
  it('keeps 在 inside a title but drops it before a removed time', () => {
    expect(one('在家写报告').title).toBe('在家写报告');
    expect(one('在下午三点开会').title).toBe('开会');
  });
  it('clamps absurd durations on done items to the 8 hour limit', () => {
    expect(one('just worked for 20 hours').duration_minutes).toBe(480);
  });
  it('handles mixed case and extra spaces', () => {
    expect(one('  MEETING   AT   3PM  ')).toMatchObject({ start_time: '15:00' });
  });
  it('does not treat quantities as times or durations', () => {
    const r = one('buy 3 apples');
    expect(r.start_time).toBeUndefined();
    expect(r.duration_minutes).toBeUndefined();
    expect(r.title).toBe('buy 3 apples');
  });
  it('a plan that would run past midnight stays untimed instead of overflowing', () => {
    const late = new Date(2026, 11, 12, 23, 50);
    const r = parse('this evening a long task for 2 hours', today, late)[0];
    expect(r.start_time).toBeUndefined();
    expect(r.time_segment).toBe('evening');
  });
  it('a duration with no start is kept for display but untimed', () => {
    expect(one('read for 2 hours')).toMatchObject({ type: 'plan', duration_minutes: 120 });
    expect(one('read for 2 hours').start_time).toBeUndefined();
  });
});

describe('sheet helpers', () => {
  it('planHasSignal', () => {
    expect(planHasSignal(parse('buy fish oil'))).toBe(false);
    expect(planHasSignal(parse('buy fish oil, call mom'))).toBe(true);
    expect(planHasSignal(parse('meeting at 3pm'))).toBe(true);
    expect(planHasSignal(parse('刚吃了饭'))).toBe(true);
    expect(planHasSignal(parse('今晚看书'))).toBe(true);
  });
  it('looksLikeQuestionOrEdit', () => {
    for (const t of ['what did I do today', '把开会改到四点', 'move the meeting to 4pm', '今天做了多少', 'cancel the gym', '几点开会']) {
      expect(looksLikeQuestionOrEdit(t)).toBe(true);
    }
    for (const t of ['meeting at 3pm', '买鱼油', 'wrote the report 2 hours ago']) {
      expect(looksLikeQuestionOrEdit(t)).toBe(false);
    }
  });
  it('withDuration replaces the duration and drops a stale end time', () => {
    const r = withDuration({ type: 'plan', title: 'x', tags: [], start_time: '15:00', end_time: '16:00', duration_minutes: 60 }, 45);
    expect(r.duration_minutes).toBe(45);
    expect(r.end_time).toBeUndefined();
    expect(withDuration(r, undefined).duration_minutes).toBeUndefined();
    expect(withDuration(r, -3).duration_minutes).toBeUndefined();
  });
  it('withEnd keeps the duration consistent', () => {
    const r = withEnd({ type: 'plan', title: 'x', tags: [], start_time: '15:00', duration_minutes: 30 }, '16:15');
    expect(r).toMatchObject({ end_time: '16:15', duration_minutes: 75 });
    const cleared = withEnd(r, '');
    expect(cleared.end_time).toBeUndefined();
    expect(cleared.duration_minutes).toBe(75);
  });
});

describe('what each parsed item writes', () => {
  const act = (text: string) => parse(text).map(r => mapAssistantItem(r, { text: r.title, selectedDate: today, nowMs: now.getTime() }));

  it('a to-do with a time becomes a scheduled block with plan_started_at / plan_ended_at', () => {
    const [a] = act('meeting at 4pm for an hour');
    expect(a.kind).toBe('todo');
    if (a.kind !== 'todo') return;
    expect(a.options).toEqual({
      plan_started_at: new Date(2026, 11, 12, 16, 0).toISOString(),
      plan_ended_at: new Date(2026, 11, 12, 17, 0).toISOString(),
    });
    expect(a.segment).toBe('afternoon');
  });
  it('a done item becomes a completed block at the spoken past time', () => {
    const [a] = act('done two hours ago, wrote the report');
    expect(a.kind).toBe('todo');
    if (a.kind !== 'todo') return;
    expect(a.options).toMatchObject({
      is_completed: true,
      progress: 100,
      timer_started_at: new Date(2026, 11, 12, 12, 30).toISOString(),
      timer_ended_at: new Date(2026, 11, 12, 13, 0).toISOString(),
      timer_seconds: 1800,
      plan_started_at: null,
      plan_ended_at: null,
    });
  });
  it('every done phrase the parser makes can actually be logged', () => {
    for (const t of ['刚写了两小时报告', '10 minutes ago I called mom', 'called mom 2 minutes ago', '两小时前写了报告', 'I just finished the report', '早上九点开了会']) {
      const [a] = act(t);
      expect(a.kind, t).toBe('todo');
    }
  });
  it('a plain to-do is a plain todo', () => {
    const [a] = act('买鱼油');
    expect(a).toMatchObject({ kind: 'todo', title: '买鱼油', segment: 'anytime' });
  });
  it('tomorrow is a due item with its date', () => {
    const [a] = act('明天下午3点开会');
    expect(a).toMatchObject({ kind: 'due', title: '开会', dueDate: '2026-12-13T15:00' });
  });
});
