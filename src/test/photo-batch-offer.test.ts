process.env.TZ = 'America/New_York';

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { preparePhotoBatch, usePhotoBatchOffer } from '@/hooks/usePhotoBatchOffer';

// Synthetic files with no EXIF: only their file dates, which count as weak times.
const file = (name: string, h: number, m: number) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], name, { type: 'image/jpeg', lastModified: new Date(2026, 3, 8, h, m).getTime() });
const NOW = new Date(2026, 3, 8, 22, 0).getTime();

describe('preparePhotoBatch', () => {
  it('falls back to file dates and groups by the 60-minute gap', async () => {
    const batch = await preparePhotoBatch([file('b.jpg', 15, 0), file('a.jpg', 11, 0), file('c.jpg', 15, 10)], { now: NOW, fallbackDateKey: '2026-04-08' });
    expect(batch.files.size).toBe(3);
    expect(batch.groups.map(g => g.photos.map(p => p.time))).toEqual([['11:00'], ['15:00', '15:10']]);
    expect(batch.groups.every(g => g.photos.every(p => p.timeSource === 'file'))).toBe(true);
  });
});

describe('usePhotoBatchOffer', () => {
  it('offers the newest pick and forgets it on clear', async () => {
    const { result } = renderHook(() => usePhotoBatchOffer('2026-04-08'));
    act(() => result.current.consider([file('a.jpg', 9, 0), file('b.jpg', 13, 0)]));
    await waitFor(() => expect(result.current.batch?.groups).toHaveLength(2));
    expect(result.current.open).toBe(false);
    act(() => result.current.clear());
    expect(result.current.batch).toBeNull();
  });

  it('a pick cleared before it was read is never offered; openNow opens the sheet', async () => {
    const { result } = renderHook(() => usePhotoBatchOffer('2026-04-08'));
    act(() => { result.current.consider([file('a.jpg', 9, 0), file('b.jpg', 13, 0)]); result.current.clear(); });
    await new Promise(r => setTimeout(r, 20));
    expect(result.current.batch).toBeNull();
    act(() => result.current.consider([file('c.jpg', 9, 0)], { openNow: true }));
    await waitFor(() => expect(result.current.open).toBe(true));
  });

  it('keeps only the moments that failed after a save', async () => {
    const { result } = renderHook(() => usePhotoBatchOffer('2026-04-08'));
    act(() => result.current.consider([file('a.jpg', 9, 0), file('b.jpg', 13, 0)]));
    await waitFor(() => expect(result.current.batch).not.toBeNull());
    const [, second] = result.current.batch!.groups;
    act(() => result.current.keepOnly([second]));
    expect(result.current.batch?.groups).toEqual([second]);
    act(() => result.current.keepOnly([]));
    expect(result.current.batch).toBeNull();
  });
});
