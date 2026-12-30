import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { BASEMAP_TIMEOUT_MS, watchBasemap } from '@/components/views/LifeGlobe';
import { composerLiftPx } from '@/lib/composerLift';

// pm audit #28: a blocked tile host (or a slow one) left the Map world a blank
// frame with only the replay button. The globe now reports the failure so the
// frame collapses, and never does once the basemap has drawn.
function fakeMap(styleLoaded = false, sources: Record<string, unknown> = { openmaptiles: {} }) {
  const on: Record<string, Array<(e: unknown) => void>> = {};
  const map = {
    on: (type: string, fn: (e: unknown) => void) => { (on[type] ??= []).push(fn); },
    isStyleLoaded: () => styleLoaded,
    getStyle: () => ({ sources }),
  } as unknown as MapLibreMap;
  const emit = (type: string, e: unknown) => on[type]?.forEach((fn) => fn(e));
  return { map, emit, setStyleLoaded: (v: boolean) => { styleLoaded = v; } };
}

describe('globe basemap watchdog', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('fails once when the style cannot load', () => {
    const { map, emit } = fakeMap();
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    emit('error', { error: { message: 'Failed to fetch' } });
    emit('error', { error: { message: 'Failed to fetch' } });
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('fails when the first basemap tiles all fail, not on errors from its own pin sources', () => {
    const { map, emit } = fakeMap(true);
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    for (let i = 0; i < 5; i += 1) emit('error', { sourceId: 'life-clusters' });
    emit('error', { error: { message: 'image missing' } });
    expect(onFail).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i += 1) emit('error', { sourceId: 'openmaptiles' });
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('counts a loaded style with no tiled basemap source as drawn', () => {
    const { map, emit } = fakeMap(true, { 'life-clusters': {} });
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    emit('load', {});
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS * 2);
    expect(onFail).not.toHaveBeenCalled();
  });

  it('still waits for tiles after load when the style has a basemap source', () => {
    const { map, emit } = fakeMap(true);
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    emit('load', {});
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('fails after the timeout when nothing has drawn', () => {
    const { map, emit } = fakeMap(true);
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    emit('data', { dataType: 'source', sourceId: 'life-clusters', tile: {} });
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS - 1);
    expect(onFail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('keeps the working globe once one basemap tile has drawn', () => {
    const { map, emit } = fakeMap(true);
    const onFail = vi.fn();
    watchBasemap(map, onFail, []);
    emit('data', { dataType: 'source', sourceId: 'openmaptiles', tile: {} });
    for (let i = 0; i < 10; i += 1) emit('error', { sourceId: 'openmaptiles' });
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS * 2);
    expect(onFail).not.toHaveBeenCalled();
  });

  it('stops its timer on cleanup', () => {
    const { map } = fakeMap(true);
    const onFail = vi.fn();
    const cleanups: Array<() => void> = [];
    watchBasemap(map, onFail, cleanups);
    cleanups.forEach((fn) => fn());
    vi.advanceTimersByTime(BASEMAP_TIMEOUT_MS * 2);
    expect(onFail).not.toHaveBeenCalled();
  });
});

// Phone: a composer grown to several lines slid under the floating timer pill.
describe('composer lift for the phone timer pill', () => {
  it('lifts the pill above a composer docked at the bottom, by its measured top', () => {
    expect(composerLiftPx({ top: 686, bottom: 830, height: 144 }, 844)).toBe(844 - 686 + 8);
  });

  it('ignores a composer that is not docked at the bottom, or not laid out', () => {
    expect(composerLiftPx({ top: 200, bottom: 300, height: 100 }, 844)).toBe(0);
    expect(composerLiftPx({ top: 0, bottom: 0, height: 0 }, 844)).toBe(0);
    expect(composerLiftPx({ top: 700, bottom: 800, height: 100 }, 0)).toBe(0);
  });
});
