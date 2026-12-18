import { describe, expect, it } from 'vitest';
import { getDailyArtwork, headerImageAlt } from '@/lib/dailyArtwork';

describe('getDailyArtwork', () => {
  it('returns the same open-access artwork throughout a local day', () => {
    const morning = getDailyArtwork(new Date(2026, 9, 4, 8, 15));
    const evening = getDailyArtwork(new Date(2026, 9, 4, 22, 45));

    expect(evening).toEqual(morning);
    expect(morning.imageUrl).toMatch(/^https:\/\/www\.artic\.edu\/iiif\/2\/.+\/full\/843,\/0\/default\.jpg$/);
    expect(morning.artworkUrl).toBe(`https://www.artic.edu/artworks/${morning.id}`);
  });

  it('rotates to a different work on the next day', () => {
    const today = getDailyArtwork(new Date(2026, 9, 4));
    const tomorrow = getDailyArtwork(new Date(2026, 9, 5));

    expect(tomorrow.id).not.toBe(today.id);
  });
});


describe('headerImageAlt', () => {
  const art = { title: 'A Sunday on La Grande Jatte — 1884', artist: 'Georges Seurat', imageUrl: 'https://art/x.jpg' };
  const fb = { monet: '/assets/monet.jpg', still: '/assets/still.jpg' };

  it("names the day's artwork while it is shown", () => {
    expect(headerImageAlt(art.imageUrl, art, fb)).toBe('A Sunday on La Grande Jatte — 1884 by Georges Seurat');
  });

  it('follows the Monet fallback instead of still naming the Seurat', () => {
    expect(headerImageAlt(fb.monet, art, fb)).toBe('Impression, Sunrise by Claude Monet');
  });

  it('describes the last-resort still life', () => {
    expect(headerImageAlt(fb.still, art, fb)).toMatch(/cup of coffee/);
  });

  it('a home image chosen by the user stays "Home image"', () => {
    expect(headerImageAlt('https://u/home.jpg', art, fb, true)).toBe('Home image');
  });
});
