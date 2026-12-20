import { describe, expect, it } from 'vitest';
import { RECAP_STICKER_KINDS, pickRecapSticker, stickerTiltFor } from '@/lib/recapSticker';

describe('pickRecapSticker', () => {
  it('maps meal, coffee, sleep, exercise, commute and errand words to their own stickers', () => {
    expect(pickRecapSticker({ title: 'Lunch with the lab group' })).toBe('meal');
    expect(pickRecapSticker({ title: 'Cooked dinner' })).toBe('meal');
    expect(pickRecapSticker({ title: 'Coffee and a croissant' })).toBe('coffee');
    expect(pickRecapSticker({ title: 'Afternoon nap' })).toBe('rest');
    expect(pickRecapSticker({ title: 'Morning run' })).toBe('move');
    expect(pickRecapSticker({ title: 'Walked past the library' })).toBe('move');
    expect(pickRecapSticker({ title: 'Take the train to campus' })).toBe('commute');
    expect(pickRecapSticker({ title: 'Grocery pickup' })).toBe('errand');
    expect(pickRecapSticker({ title: 'Took a photo of the steps' })).toBe('photo');
    expect(pickRecapSticker({ title: 'Call home' })).toBe('social');
  });

  it('a Deep or Admin entry wears a work sticker, never the shopping bag', () => {
    expect(pickRecapSticker({ title: 'Payments to reconcile' })).toBe('errand');
    expect(pickRecapSticker({ title: 'Payments to reconcile', workType: 'deep' })).toBe('work');
    expect(pickRecapSticker({ title: 'Payments to reconcile', workType: 'admin' })).toBe('work');
    expect(pickRecapSticker({ title: 'Buy groceries', workType: 'deep' })).toBe('work');
    expect(pickRecapSticker({ title: 'Read chapter 3', tags: ['study'], workType: 'deep' })).toBe('study');
    expect(pickRecapSticker({ title: 'Grocery pickup', workType: 'errand' })).toBe('errand');
  });

  it('puts the food wheel dishes (English and Chinese) on the meal sticker, and the meal tag too', () => {
    for (const title of ['Udon', 'Vietnamese pho', 'Celery & beef', 'Eggplant & mince', 'Pao fan', 'Bolognese', 'Spaghetti carbonara', 'Chicken noodle soup']) {
      expect(pickRecapSticker({ title }), title).toBe('meal');
    }
    for (const title of ['乌冬面', '越南粉', '芹菜炒肉', '茄丁肉末', '泡饭', '意式肉酱意面']) {
      expect(pickRecapSticker({ title }), title).toBe('meal');
    }
    // A dish the keywords have never heard of still wears it through the tag the wheel adds.
    expect(pickRecapSticker({ title: 'Grandma special', tags: ['meal'] })).toBe('meal');
    // "pho" is a whole word: a photo is still a photo.
    expect(pickRecapSticker({ title: 'Took a photo of the steps' })).toBe('photo');
  });

  it('matches Chinese keywords', () => {
    expect(pickRecapSticker({ title: '吃午饭' })).toBe('meal');
    expect(pickRecapSticker({ title: '去跑步' })).toBe('move');
    // Owner: "gym这么常见都没有对应贴纸吗".
    expect(pickRecapSticker({ title: '小小gym一下' })).toBe('gym');
    expect(pickRecapSticker({ title: '健身房练腿' })).toBe('gym');
    expect(pickRecapSticker({ title: 'Leg day at the gym' })).toBe('gym');
    expect(pickRecapSticker({ title: 'Morning workout' })).toBe('gym');
    expect(pickRecapSticker({ title: 'x', emoji: '🏋️' })).toBe('gym');
    expect(pickRecapSticker({ title: '午休' })).toBe('rest');
  });

  it('does not fire on the middle of a word', () => {
    expect(pickRecapSticker({ title: 'Sidewalk chalk', emoji: undefined })).not.toBe('move');
    expect(pickRecapSticker({ title: 'Brunchy vibes' })).toBe('meal'); // a word-start match still counts
    expect(pickRecapSticker({ title: 'Stripe invoice' })).not.toBe('commute');
  });

  it('falls back from tags, to the auto-classified category, to the typed emoji, to the star', () => {
    expect(pickRecapSticker({ title: 'Untitled', tags: ['study'] })).toBe('study');
    expect(pickRecapSticker({ title: 'Quarterly thing', tags: ['work'] })).toBe('work');
    expect(pickRecapSticker({ title: 'Quarterly thing', tags: ['shopping'] })).toBe('errand');
    expect(pickRecapSticker({ title: 'Problem set 4' })).toBe('study');
    expect(pickRecapSticker({ title: 'Zzz', emoji: '📸' })).toBe('photo');
    expect(pickRecapSticker({ title: 'Qwerty', emoji: '📅' })).toBe('event');
    expect(pickRecapSticker({ title: 'Qwerty', tags: ['nonsense-tag'] })).toBe('star');
    expect(pickRecapSticker({})).toBe('star');
  });

  it('only ever returns a drawn sticker', () => {
    for (const title of ['x', 'Lunch', 'Gym', '', 'Dentist']) {
      expect(RECAP_STICKER_KINDS).toContain(pickRecapSticker({ title }));
    }
  });
});

describe('stickerTiltFor', () => {
  it('is stable for one id, differs between ids, stays small and is never flat', () => {
    expect(stickerTiltFor('moment-a')).toBe(stickerTiltFor('moment-a'));
    const tilts = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(stickerTiltFor);
    expect(new Set(tilts).size).toBeGreaterThan(2);
    for (const t of tilts) {
      expect(Math.abs(t)).toBeGreaterThan(0);
      expect(Math.abs(t)).toBeLessThanOrEqual(10);
    }
  });
});
