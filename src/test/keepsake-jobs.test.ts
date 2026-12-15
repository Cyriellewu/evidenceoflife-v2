import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const segmentImage = vi.fn();
vi.mock('@/lib/sticker/segment', () => ({ segmentImage: (...a: unknown[]) => segmentImage(...a) }));
vi.mock('@/lib/sticker/image', () => ({
  loadPhoto: async () => ({ pixels: { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(200) }, url: 'blob:photo' }),
  cropToContent: (b: unknown) => b,
  pixelsToWebpBlob: async () => new Blob(['webp'], { type: 'image/webp' }),
  resolveInkColor: () => [10, 10, 10],
}));

import {
  attachKeepsakeJob,
  registerKeepsakeLander,
  resetKeepsakeJobs,
  startKeepsakeJob,
  type KeepsakeLander,
} from '@/lib/keepsakeJobs';

const photo = (s = 'original') => new Blob([s], { type: 'image/png' });
const lander = (): KeepsakeLander & { land: ReturnType<typeof vi.fn>; failed: ReturnType<typeof vi.fn> } => ({
  land: vi.fn(() => true),
  failed: vi.fn(),
});
const flush = () => new Promise((r) => setTimeout(r, 20));
// Wait for this test's cut-out to start, so finish/fail never resolve a previous test's promise on a slow runner.
const started = () => vi.waitFor(() => expect(segmentImage).toHaveBeenCalledTimes(1));
let finish: (v: unknown) => void;
let fail: (e: Error) => void;

beforeEach(() => {
  resetKeepsakeJobs();
  segmentImage.mockReset();
  segmentImage.mockImplementation(() => new Promise((res, rej) => { finish = res; fail = rej; }));
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => resetKeepsakeJobs());

const found = () => finish({ width: 4, height: 4, alpha: Uint8ClampedArray.from({ length: 16 }, (_, i) => ([5, 6, 9, 10].includes(i) ? 255 : 0)) /* a centred subject */ });

describe('keepsake jobs', () => {
  it('asking again for the same photo joins the running job (no duplicate cut-out)', async () => {
    const a = await startKeepsakeJob({ file: photo(), userId: 'u1', sourceUrl: 'data:a' });
    const b = await startKeepsakeJob({ file: photo(), userId: 'u1', sourceUrl: 'data:a' });
    expect(b).toBe(a);
    await flush();
    expect(segmentImage).toHaveBeenCalledTimes(1);
    expect((await startKeepsakeJob({ file: photo('other'), userId: 'u1', sourceUrl: 'data:b' })).id).not.toBe(a.id);
  });

  it('lands the sticker on an attached moment exactly once', async () => {
    const l = lander();
    registerKeepsakeLander(l);
    const job = await startKeepsakeJob({ file: photo(), userId: 'u1', sourceUrl: 'data:a' });
    attachKeepsakeJob(job, { momentId: 'm1', dateStr: '2026-06-10' });
    attachKeepsakeJob(job, { momentId: 'm2', dateStr: '2026-06-10' }); // a second attach is ignored
    await started();
    found();
    await vi.waitFor(() => expect(l.land).toHaveBeenCalledTimes(1));
    await flush();
    expect(l.land).toHaveBeenCalledTimes(1);
    expect(l.land.mock.calls[0][0]).toMatchObject({ momentId: 'm1' });
    expect(l.land.mock.calls[0][1].dataUrl).toMatch(/^data:image\/webp/);
    expect(l.failed).not.toHaveBeenCalled();
  });

  it('a failure after attaching tells the lander and never lands', async () => {
    const l = lander();
    registerKeepsakeLander(l);
    const job = await startKeepsakeJob({ file: photo(), userId: 'u1', sourceUrl: 'data:a' });
    attachKeepsakeJob(job, { momentId: 'm1', dateStr: '2026-06-10' });
    await started();
    fail(new Error('server down'));
    await vi.waitFor(() => expect(l.failed).toHaveBeenCalledTimes(1));
    expect(l.land).not.toHaveBeenCalled();
  });

  it('a result that arrives while no Recap is on screen lands when one comes back', async () => {
    const job = await startKeepsakeJob({ file: photo(), userId: 'u1', sourceUrl: 'data:a' });
    attachKeepsakeJob(job, { momentId: 'm1', dateStr: '2026-06-10' });
    await started();
    found();
    await vi.waitFor(() => expect(job.kept).not.toBeNull());
    const l = lander();
    registerKeepsakeLander(l);
    expect(l.land).toHaveBeenCalledTimes(1);
  });
});
