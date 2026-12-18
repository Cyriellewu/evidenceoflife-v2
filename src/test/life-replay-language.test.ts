import { describe, expect, it } from 'vitest';
import { buildLocalLifeReplay, pickReplayLang } from '@/components/views/today/todayHelpers';

describe('Life Replay language follows the UI language, not the moments', () => {
  const zhEvents = [
    { time: '09:10', title: '早上去公园散步', duration: '20m' },
    { time: '10:30', title: '在图书馆看了两章书', duration: '45m' },
    { time: '12:05', title: '和朋友在食堂吃午饭 聊了很久', duration: '40m' },
    { time: '15:20', title: '下午写完了作业的第一部分', duration: '60m' },
  ];
  const enEvents = [
    { time: '09:10', title: 'Coffee with Sam', duration: '20m' },
    { time: '10:30', title: 'Gym session', duration: '45m' },
    { time: '12:05', title: 'Read a chapter', duration: '40m' },
  ];

  it('picks the UI language whatever the moments are written in', () => {
    expect(pickReplayLang(zhEvents.map(e => e.title), 'en')).toBe('en');
    expect(pickReplayLang(enEvents.map(e => e.title), 'zh')).toBe('zh');
    expect(pickReplayLang(['☕', '🏃'], 'zh')).toBe('zh');
    expect(pickReplayLang(['☕', '🏃'], 'en')).toBe('en');
  });

  it('Chinese UI + English moments -> pure Chinese, the English titles are counted not quoted', () => {
    const story = buildLocalLifeReplay(enEvents, 'zh')!;
    expect(story).not.toMatch(/[A-Za-z]/);
    expect(story).toMatch(/3个瞬间/);
    expect(story).not.toMatch(/You started|across \d+ moments/);
  });

  it('English UI + Chinese moments -> pure English, the Chinese titles are counted not quoted', () => {
    const story = buildLocalLifeReplay(zhEvents, 'en')!;
    expect(story).not.toMatch(/[\u3400-\u9fff]/);
    expect(story).toMatch(/4 moments today/);
  });

  it('keeps titles in the story language verbatim, in that language\'s quotes', () => {
    const zh = buildLocalLifeReplay(zhEvents, 'zh')!;
    expect(zh).toContain('「早上去公园散步」');
    expect(zh).toContain('「下午写完了作业的第一部分」');
    expect(zh).not.toMatch(/[A-Za-z]/);
    const en = buildLocalLifeReplay(enEvents, 'en')!;
    expect(en).toContain('\u201cCoffee with Sam\u201d');
    expect(en).toContain('\u201cRead a chapter\u201d');
  });

  it('the owner\'s mixed day reads in one language, with the other-script titles counted', () => {
    const day = [
      { time: '00:16', title: 'Juicy', duration: '15m' },
      { time: '08:00', title: 'Bike map', duration: '30m' },
      { time: '12:00', title: '宝宝接广啦！', duration: '60m' },
      { time: '20:00', title: 'OA*2', duration: '30m' },
    ];
    const zh = buildLocalLifeReplay(day, 'zh', undefined, '2026-12-15')!;
    expect(zh).toContain('「宝宝接广啦！」');
    expect(zh.replace(/「宝宝接广啦！」/g, '')).not.toMatch(/[A-Za-z]/);
    expect(zh).toContain('另外还有3个瞬间');
    const en = buildLocalLifeReplay(day, 'en', undefined, '2026-12-15')!;
    expect(en).not.toMatch(/[\u3400-\u9fff]/);
    expect(en).toContain('\u201cJuicy\u201d');
    expect(en).toContain('\u201cOA*2\u201d');
    expect(en).toContain('Plus 2 other moments');
    expect(en.split(/(?<=\.)\s/)).toHaveLength(2);
  });

  it('is deterministic per day and varies across days', () => {
    const a = buildLocalLifeReplay(enEvents, 'en', undefined, '2026-12-15');
    expect(buildLocalLifeReplay(enEvents, 'en', undefined, '2026-12-15')).toBe(a);
    const days = Array.from({ length: 10 }, (_, i) => buildLocalLifeReplay(enEvents, 'en', undefined, `2026-12-${10 + i}`));
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  it('mixed moments follow the UI language; the toggle overrides it', () => {
    const mixed = [
      { time: '09:25', title: 'Morning!', duration: '20m' },
      { time: '10:10', title: '小coffee', duration: '15m' },
      { time: '11:00', title: '终于有货了', duration: '10m' },
      { time: '14:00', title: 'Interview prep', duration: '60m' },
    ];
    const zh = buildLocalLifeReplay(mixed, 'zh')!;
    expect(zh).not.toMatch(/[A-Za-z]/);
    expect(zh).toContain('「终于有货了」');
    const en = buildLocalLifeReplay(mixed, 'en')!;
    expect(en).not.toMatch(/[\u3400-\u9fff]/);
    expect(en).toContain('\u201cMorning\u201d');
    expect(en).toContain('\u201cInterview prep\u201d');
    expect(buildLocalLifeReplay(mixed, 'en', 'zh')).toBe(zh);
    expect(buildLocalLifeReplay(mixed, 'zh', 'en')).toBe(en);
  });
});
