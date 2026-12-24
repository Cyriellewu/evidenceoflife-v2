import { describe, expect, it, vi } from 'vitest';
import {
  MAX_CAPTION, MAX_DAY_TEXT, MAX_SPLIT_GROUPS,
  buildDaySplitRequest, localSplit, requestDaySplit, splitDayText, validateDaySplitResponse,
} from '@/lib/daySplit';

// Synthetic day descriptions only.
describe('splitDayText', () => {
  it('cuts Chinese at sentence ends, 然后 / 之后 / ，再 and a time of day after a comma', () => {
    expect(splitDayText('先去领了pin，然后在洛克菲勒逛了逛，晚上回家做题。')).toEqual(['先去领了pin', '在洛克菲勒逛了逛', '晚上回家做题']);
    expect(splitDayText('上午在图书馆看书。中午和朋友吃饭，再去公园走了走')).toEqual(['上午在图书馆看书', '中午和朋友吃饭', '去公园走了走']);
  });

  it('leaves 再 inside a phrase alone', () => {
    expect(splitDayText('和他说了再见')).toEqual(['和他说了再见']);
  });

  it('cuts English at sentence ends and then / after that / finally', () => {
    expect(splitDayText('Picked up the pin, then walked around Rockefeller Center. After that I went home and did problem sets'))
      .toEqual(['Picked up the pin', 'walked around Rockefeller Center', 'I went home and did problem sets']);
  });

  it('does not split on a decimal point or an abbreviation dot mid-word', () => {
    expect(splitDayText('Ran 5.2 km')).toEqual(['Ran 5.2 km']);
  });
});

describe('localSplit', () => {
  it('one piece per moment when the counts match, in order', () => {
    expect(localSplit('Library. Then lunch. Then the park', 3, 'en').captions).toEqual(['Library', 'lunch', 'the park']);
  });

  it('fewer pieces than moments: the first moments get them, the rest stay empty', () => {
    expect(localSplit('图书馆，然后吃饭', 4, 'zh').captions).toEqual(['图书馆', '吃饭', null, null]);
  });

  it('more pieces than moments: spread evenly, keeping the order', () => {
    expect(localSplit('a. b. c. d. e', 2, 'en').captions).toEqual(['a, b, c', 'd, e']);
    expect(localSplit('甲。乙。丙', 2, 'zh').captions).toEqual(['甲，乙', '丙']);
  });

  it('empty text or no moments gives nothing, and never suggests places', () => {
    expect(localSplit('   ', 2, 'en')).toEqual({ captions: [null, null], places: [null, null] });
    expect(localSplit('hello', 0, 'en')).toEqual({ captions: [], places: [] });
  });

  it('caps each caption', () => {
    expect(localSplit('x'.repeat(500), 1, 'en').captions[0]).toHaveLength(MAX_CAPTION);
  });
});

describe('validateDaySplitResponse', () => {
  const ok = { captions: [{ index: 1, caption: 'Lunch', place: null }, { index: 0, caption: ' Library ', place: 'Butler Library' }] };

  it('accepts one entry per moment, in any order, trimming captions', () => {
    expect(validateDaySplitResponse(ok, 2)).toEqual({ captions: ['Library', 'Lunch'], places: ['Butler Library', null] });
  });

  it('accepts a JSON string and null captions', () => {
    expect(validateDaySplitResponse(JSON.stringify({ captions: [{ index: 0, caption: null }] }), 1)).toEqual({ captions: [null], places: [null] });
  });

  it('rejects the wrong length, repeated or out-of-range indexes and wrong types', () => {
    expect(validateDaySplitResponse(ok, 3)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0, caption: 'a' }, { index: 0, caption: 'b' }] }, 2)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 2, caption: 'a' }] }, 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0.5, caption: 'a' }] }, 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0, caption: 42 }] }, 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0, caption: 'a', place: {} }] }, 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: 'nope' }, 1)).toBeNull();
    expect(validateDaySplitResponse(null, 1)).toBeNull();
  });

  it('rejects malformed JSON and runaway captions; caps long ones', () => {
    expect(validateDaySplitResponse('{"captions": [', 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0, caption: 'y'.repeat(MAX_CAPTION * 2 + 1) }] }, 1)).toBeNull();
    expect(validateDaySplitResponse({ captions: [{ index: 0, caption: 'y'.repeat(MAX_CAPTION + 50) }] }, 1)!.captions[0]).toHaveLength(MAX_CAPTION);
  });
});

describe('buildDaySplitRequest', () => {
  it('sends only text, language and per-moment time, place name and photo count, capped', () => {
    const groups = Array.from({ length: 40 }, (_, i) => ({ index: i, start: '11:00', end: null, place: 'p'.repeat(100), photos: 2 }));
    const req = buildDaySplitRequest(`  ${'t'.repeat(3000)}  `, 'en', groups);
    expect(req.text).toHaveLength(MAX_DAY_TEXT);
    expect(req.groups).toHaveLength(MAX_SPLIT_GROUPS);
    expect(req.groups[0]).toEqual({ index: 0, start: '11:00', end: null, place: 'p'.repeat(80), photos: 2 });
    expect(Object.keys(req).sort()).toEqual(['groups', 'lang', 'text']);
  });
});

describe('requestDaySplit', () => {
  const req = buildDaySplitRequest('Library, then lunch', 'en', [
    { index: 0, start: '11:00', end: '11:30', place: null, photos: 3 },
    { index: 1, start: '13:00', end: null, place: 'Joe Coffee', photos: 1 },
  ]);

  it('demo: never calls the network, splits locally', async () => {
    const invoke = vi.fn();
    const res = await requestDaySplit(req, { isDemo: true, invoke });
    expect(invoke).not.toHaveBeenCalled();
    expect(res).toMatchObject({ source: 'local', fallback: false, captions: ['Library', 'lunch'] });
  });

  it('uses a valid server answer', async () => {
    const invoke = vi.fn(async () => ({ data: { captions: [{ index: 0, caption: 'Reading' }, { index: 1, caption: 'Lunch with Ana' }] }, error: null }));
    const res = await requestDaySplit(req, { isDemo: false, invoke });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ source: 'server', captions: ['Reading', 'Lunch with Ana'] });
  });

  it('falls back to the local splitter on an error, a throw or an invalid answer', async () => {
    for (const invoke of [
      vi.fn(async () => ({ data: null, error: new Error('500') })),
      vi.fn(async () => { throw new Error('offline'); }),
      vi.fn(async () => ({ data: { captions: [{ index: 0, caption: 'only one' }] }, error: null })),
    ]) {
      const res = await requestDaySplit(req, { isDemo: false, invoke });
      expect(res).toMatchObject({ source: 'local', fallback: true, captions: ['Library', 'lunch'] });
    }
  });
});
