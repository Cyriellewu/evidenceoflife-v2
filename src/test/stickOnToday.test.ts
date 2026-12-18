import { describe, expect, it, vi } from 'vitest';
import { stickOnToday } from '@/lib/stickOnToday';
import { anchoredTodayStr, DEMO_DAY_STR } from '@/lib/demoAnchor';
import { stickDraft } from '@/lib/foodWheel';

describe('stickOnToday', () => {
  it('writes the dish dated today, then opens Day / Recap on the new moment', async () => {
    const addMoment = vi.fn().mockResolvedValue({ id: 'm-new' });
    const showInRecap = vi.fn();
    const draft = stickDraft('Udon', 'udon');
    const moment = await stickOnToday(draft, { addMoment, landingDemoMode: false, showInRecap });
    expect(addMoment).toHaveBeenCalledWith({ ...draft, date: anchoredTodayStr(false) });
    expect(showInRecap).toHaveBeenCalledWith('m-new');
    expect(moment).toEqual({ id: 'm-new' });
  });

  it('in the public demo it lands on the pinned demo day', async () => {
    const addMoment = vi.fn().mockResolvedValue({ id: 'd1' });
    await stickOnToday(stickDraft('Pho', 'pho'), { addMoment, landingDemoMode: true, showInRecap: vi.fn() });
    expect(addMoment.mock.calls[0][0].date).toBe(DEMO_DAY_STR);
  });

  it('stays on the food wheel when nothing was written', async () => {
    const showInRecap = vi.fn();
    const failed = await stickOnToday(stickDraft('Udon', 'udon'), { addMoment: vi.fn().mockResolvedValue(undefined), landingDemoMode: false, showInRecap });
    expect(failed).toBeUndefined();
    expect(showInRecap).not.toHaveBeenCalled();
  });
});
