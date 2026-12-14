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

  it('Chinese UI + English moments -> Chinese template, titles kept', () => {
    const story = buildLocalLifeReplay(enEvents, 'zh')!;
    expect(story).toMatch(/^今天一共串起了 3 个片段/);
    expect(story).toContain('Coffee with Sam');
    expect(story).not.toMatch(/You started|across \d+ moments/);
  });

  it('English UI + Chinese moments -> English template, titles kept', () => {
    const story = buildLocalLifeReplay(zhEvents, 'en')!;
    expect(story).toMatch(/^You started with 早上去公园散步 at 09:10/);
    expect(story).not.toMatch(/今天一共串起了/);
  });

  it('mixed moments follow the UI language; the toggle overrides it', () => {
    const mixed = [
      { time: '09:25', title: 'Morning!', duration: '20m' },
      { time: '10:10', title: '小coffee', duration: '15m' },
      { time: '11:00', title: '终于有货了', duration: '10m' },
      { time: '14:00', title: 'Interview prep', duration: '60m' },
    ];
    expect(buildLocalLifeReplay(mixed, 'zh')).toMatch(/^今天一共串起了 4 个片段/);
    expect(buildLocalLifeReplay(mixed, 'en')).toMatch(/^You started with Morning at 09:25/);
    expect(buildLocalLifeReplay(mixed, 'en', 'zh')).toMatch(/^今天一共串起了 4 个片段，09:25从「Morning」开始/);
    expect(buildLocalLifeReplay(mixed, 'zh', 'en')).toMatch(/^You started with Morning at 09:25/);
  });
});
