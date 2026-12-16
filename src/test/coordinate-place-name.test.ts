import { beforeAll, describe, expect, it } from 'vitest';
import { detectedPlaceName } from '@/lib/capturePlace';
import { displayPlaceName } from '@/lib/geoPlaceName';
import { placeCaptionFor } from '@/components/views/today/keepsakePostmark';
import { loadGazetteer, parseCoordinateName, placeNameFromCoords } from '@/lib/placeGeo';

const COORD = /°[NS] .*°[EW]/;

describe('coordinate-only place names', () => {
  beforeAll(async () => { await loadGazetteer(); });

  it('parses formatCoordinates output only', () => {
    expect(parseCoordinateName('67.9°N 13.1°E')).toEqual({ lat: 67.9, lng: 13.1 });
    expect(parseCoordinateName('33.9°S 18.4°W')).toEqual({ lat: -33.9, lng: -18.4 });
    expect(parseCoordinateName('Reno')).toBeNull();
    expect(parseCoordinateName('67.9, 13.1')).toBeNull();
  });

  it('names a remote point by a nearby town, not coordinates', () => {
    const en = placeNameFromCoords(67.9, 13.1, 'en');
    expect(en).not.toMatch(COORD);
    expect(en.length).toBeGreaterThan(0);
    const zh = placeNameFromCoords(67.9, 13.1, 'zh');
    expect(zh).not.toMatch(COORD);
  });

  it('keeps coordinates in open ocean', () => {
    expect(placeNameFromCoords(0, -140, 'en')).toBe('0.0°N 140.0°W');
  });

  it('detectedPlaceName falls back to the gazetteer when reverse lookup is empty', () => {
    expect(detectedPlaceName({ lat: 67.9, lng: 13.1 }, null)).not.toMatch(COORD);
    expect(detectedPlaceName({ lat: 67.9, lng: 13.1 }, { name: '', city: null })).not.toMatch(COORD);
    expect(detectedPlaceName({ lat: 67.9, lng: 13.1 }, { name: 'Reine' })).toBe('Reine');
    expect(detectedPlaceName({ lat: 0, lng: -140 }, null)).toBe('0.0°N 140.0°W');
  });

  it('display swaps an already-saved coordinate name for the fallback', () => {
    const shown = displayPlaceName('67.9°N 13.1°E', 'en');
    expect(shown.text).not.toMatch(COORD);
    expect(shown.unnamed).toBe(false);
    expect(placeCaptionFor({ name: '67.9°N 13.1°E' }, 'en')).not.toMatch(COORD);
    expect(displayPlaceName('67.9°N 13.1°E', 'zh').text).toMatch(/附近|^[^°]+$/);
  });

  it('display leaves real names and ocean coordinates alone', () => {
    expect(displayPlaceName('Joe Coffee', 'en').text).toBe('Joe Coffee');
    expect(displayPlaceName('0.0°N 140.0°W', 'en').text).toBe('0.0°N 140.0°W');
  });
});
