import { describe, expect, it } from 'vitest';
import { estimateEm, fitPlaceLabel, placeParts, POSTMARK_ARC_LABEL, POSTMARK_RING_LABEL } from '@/lib/placeLabel';

const SIXTY = 'Sand Harbor Beach at Lake Tahoe Nevada State Park Visitor Ctr';
const NAMES = ['New York', 'San Francisco', 'Columbia University', 'Truckee River Whitewater Park', '北京市', SIXTY];

describe('placeParts: the place first, the city second', () => {
  it('splits a saved "Place, City" name', () => {
    expect(placeParts('Columbia University, New York')).toEqual({ primary: 'Columbia University', secondary: 'New York' });
    expect(placeParts('New York')).toEqual({ primary: 'New York' });
    expect(placeParts('北京市')).toEqual({ primary: '北京市' });
  });

  it('skips postcodes and state codes for the second part', () => {
    expect(placeParts('333 Broadway, NY 10013, New York')).toEqual({ primary: '333 Broadway', secondary: 'New York' });
    expect(placeParts('Joe Coffee, 10027')).toEqual({ primary: 'Joe Coffee' });
  });

  it('a long official name gives its city back as the second part', () => {
    expect(placeParts('Columbia University in the City of New York, Morningside Heights')).toEqual({
      primary: 'Columbia University',
      secondary: 'New York',
    });
  });
});

describe('fitPlaceLabel on the round postmark', () => {
  it('never cuts a short name: New York is one whole line', () => {
    expect(fitPlaceLabel('New York', POSTMARK_RING_LABEL).lines).toEqual(['New York']);
    expect(fitPlaceLabel('北京市', POSTMARK_RING_LABEL).lines).toEqual(['北京市']);
  });

  it('the album arcs fit every test name; up to 30 characters whole', () => {
    for (const name of NAMES) {
      const fit = fitPlaceLabel(name, POSTMARK_ARC_LABEL);
      expect(fit.lines.length).toBeLessThanOrEqual(2);
      if (name.length <= 30) expect(fit.lines.join(' ')).not.toContain('…');
    }
    expect(fitPlaceLabel('Truckee River Whitewater Park', POSTMARK_ARC_LABEL).lines).toEqual(['Truckee River', 'Whitewater Park']);
  });

  it('the ring writes place then city when each fits a line, else the whole place alone', () => {
    expect(fitPlaceLabel('Joe Coffee, New York', POSTMARK_RING_LABEL).lines).toEqual(['Joe Coffee', 'New York']);
    expect(fitPlaceLabel('Columbia University, New York', POSTMARK_RING_LABEL)).toMatchObject({ lines: ['Columbia', 'University'], shortened: true });
  });

  it('a place with its city wraps to two lines, city second, nothing cut', () => {
    const fit = fitPlaceLabel('Columbia University, New York', { width: 9, maxLines: 2 });
    expect(fit.lines).toEqual(['Columbia University', 'New York']);
    expect(fit.shortened).toBe(false);
  });

  it.each(NAMES)('%s: every line fits; names up to 20 characters are written whole', (name) => {
    const fit = fitPlaceLabel(name, POSTMARK_RING_LABEL);
    expect(fit.lines.length).toBeGreaterThan(0);
    expect(fit.lines.length).toBeLessThanOrEqual(POSTMARK_RING_LABEL.maxLines);
    const scale = (POSTMARK_RING_LABEL.scales ?? [1])[fit.step];
    for (const line of fit.lines) expect(estimateEm(line) * scale).toBeLessThanOrEqual(POSTMARK_RING_LABEL.width + 1e-9);
    const joined = fit.lines.join(' ');
    if (name.length <= 20) {
      expect(joined).not.toContain('…');
      expect(joined.replace(/\s+/g, '')).toBe(name.replace(/\s+/g, ''));
    } else {
      // A short form: the first words, whole, never a word cut in half, no "…".
      expect(joined).not.toContain('…');
      const words = name.split(' ');
      expect(joined.startsWith(words[0])).toBe(true);
      for (const w of joined.replace('…', '').split(' ')) expect(words).toContain(w);
    }
  });

  it('a very long name keeps its first whole words: no "…", no dangling "at"', () => {
    const fit = fitPlaceLabel(SIXTY, { width: 8, maxLines: 2 });
    expect(fit.shortened).toBe(true);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.join(' ')).not.toContain('…');
    expect(fit.lines[1]).not.toMatch(/\b(at|of|the)$/);
    const words = SIXTY.split(' ');
    for (const w of fit.lines.join(' ').replace('…', '').split(' ')) expect(words).toContain(w);
  });

  it('shrinks the type before wrapping', () => {
    // Fits on one line only at the smaller size.
    const fit = fitPlaceLabel('San Francisco', { width: 6, maxLines: 2, scales: [1, 0.85] });
    expect(fit).toMatchObject({ lines: ['San Francisco'], step: 1, shortened: false });
  });

  it('a long Chinese name is cut between characters and says so with "…"', () => {
    const fit = fitPlaceLabel('北京市海淀区中关村大街五十九号中国人民大学东门', { width: 5, maxLines: 2 });
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines[1].endsWith('…')).toBe(true);
  });

  it('an empty name gives no lines', () => {
    expect(fitPlaceLabel('   ', POSTMARK_RING_LABEL).lines).toEqual([]);
  });
});
