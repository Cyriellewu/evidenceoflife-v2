import { describe, expect, it } from 'vitest';
import {
  artworkForSrc,
  getDailyArtwork,
  getDailyArtworkCandidates,
  headerImageAlt,
  nextHeaderImageSrc,
  shouldRetryDailyArtwork,
} from '@/lib/dailyArtwork';

const fb = { monet: '/assets/monet.jpg', still: '/assets/still.jpg' };
const day = new Date(2026, 9, 4, 9, 0);

describe('getDailyArtworkCandidates', () => {
  it("starts with the day's artwork and adds the next two in rotation", () => {
    const candidates = getDailyArtworkCandidates(day);
    expect(candidates).toHaveLength(3);
    expect(candidates[0]).toEqual(getDailyArtwork(day));
    // The rotation advances one work per day, so the neighbours are the next two days' works.
    expect(candidates[1]).toEqual(getDailyArtwork(new Date(2026, 9, 5)));
    expect(candidates[2]).toEqual(getDailyArtwork(new Date(2026, 9, 6)));
    expect(new Set(candidates.map((a) => a.imageUrl)).size).toBe(3);
  });

  it('wraps around the end of the rotation', () => {
    for (let d = 0; d < 14; d += 1) {
      const date = new Date(2026, 0, 1 + d);
      const candidates = getDailyArtworkCandidates(date);
      expect(candidates[1]).toEqual(getDailyArtwork(new Date(2026, 0, 2 + d)));
    }
  });
});

describe('neighbour artwork alt and caption', () => {
  const candidates = getDailyArtworkCandidates(day);

  it('names the neighbour actually shown, not the day\'s artwork', () => {
    const shown = candidates[1];
    expect(headerImageAlt(shown.imageUrl, candidates, fb)).toBe(`${shown.title} by ${shown.artist}`);
    expect(headerImageAlt(shown.imageUrl, candidates, fb)).not.toBe(`${candidates[0].title} by ${candidates[0].artist}`);
  });

  it('finds the caption artwork for the shown image only', () => {
    expect(artworkForSrc(candidates[2].imageUrl, candidates)?.artworkUrl).toBe(candidates[2].artworkUrl);
    expect(artworkForSrc(fb.monet, candidates)).toBeUndefined();
    expect(artworkForSrc('', candidates)).toBeUndefined();
  });

  it('keeps the fallback alts when given the candidate list', () => {
    expect(headerImageAlt(fb.monet, candidates, fb)).toBe('Impression, Sunrise by Claude Monet');
    expect(headerImageAlt(fb.still, candidates, fb)).toMatch(/cup of coffee/);
  });
});

describe('nextHeaderImageSrc', () => {
  const candidates = getDailyArtworkCandidates(day);

  it('tries each artwork candidate, then Monet, then the still life, then nothing', () => {
    const seen: string[] = [];
    let src = candidates[0].imageUrl;
    while (src) {
      seen.push(src);
      src = nextHeaderImageSrc(src, candidates, fb);
    }
    expect(seen).toEqual([...candidates.map((a) => a.imageUrl), fb.monet, fb.still]);
  });

  it('sends a failing home image straight to Monet', () => {
    expect(nextHeaderImageSrc('https://u/home.jpg', candidates, fb)).toBe(fb.monet);
  });
});

describe('shouldRetryDailyArtwork', () => {
  it('retries only from a bundled fallback or a blank header', () => {
    expect(shouldRetryDailyArtwork(fb.monet, fb)).toBe(true);
    expect(shouldRetryDailyArtwork(fb.still, fb)).toBe(true);
    expect(shouldRetryDailyArtwork('', fb)).toBe(true);
    expect(shouldRetryDailyArtwork(getDailyArtwork(day).imageUrl, fb)).toBe(false);
  });

  it('never replaces a home image the user chose', () => {
    expect(shouldRetryDailyArtwork(fb.monet, fb, 'https://u/home.jpg')).toBe(false);
  });
});
