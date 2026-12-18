import { afterEach, describe, expect, it, vi } from 'vitest';

const loads = vi.hoisted(() => ({ transformers: 0 }));
// The local model library. Importing it at all (even without running a model) is what must never happen on a phone.
vi.mock('@huggingface/transformers', () => {
  loads.transformers += 1;
  return { env: {}, pipeline: vi.fn() };
});

import { RemoteCutoutError, parseGradioEvents, remoteSegment, type RemoteDeps } from '@/lib/sticker/remoteCutout';
import { cutoutApiUrl, isPhoneClassDevice, resolveCutoutMode } from '@/lib/sticker/cutoutMode';
import { realSegment, resetSegmentCache, segmentImage, type SegmentProgress } from '@/lib/sticker/segment';

const API = 'https://eol-cutout.example.hf.space';
const reply = (init: { ok?: boolean; status?: number; json?: unknown; blob?: Blob }) => ({
  ok: init.ok ?? true,
  status: init.status ?? 200,
  json: async () => init.json,
  blob: async () => init.blob ?? new Blob(['png'], { type: 'image/png' }),
});
const alphaOf = (w: number, h: number) => new Uint8ClampedArray(w * h).fill(255);
const baseDeps = (over: Partial<RemoteDeps> = {}): RemoteDeps => ({
  apiUrl: API,
  encode: async () => ({ blob: new Blob(['jpg'], { type: 'image/jpeg' }), width: 4, height: 3 }),
  decodeAlpha: async (_png, w, h) => alphaOf(w, h),
  wakeAfterMs: 10,
  retryMs: 5,
 
  ...over,
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetSegmentCache();
});

/** A fake Gradio server: records every call and answers the upload / call / SSE / file flow. */
function gradioServer(over: { infoAfter?: number; callStatus?: number; sse?: string; fileStatus?: number } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  let infoTries = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const path = url.replace(API, '');
    if (path === '/gradio_api/info') {
      infoTries += 1;
      if (infoTries <= (over.infoAfter ?? 0)) {
        await new Promise((r) => setTimeout(r, 12));
        throw new TypeError('Failed to fetch');
      }
      return reply({ json: { named_endpoints: { '/cutout': {} } } });
    }
    if (path === '/gradio_api/upload') return reply({ json: ['/tmp/gradio/abc/photo.jpg'] });
    if (path === '/gradio_api/call/cutout') return reply({ ok: (over.callStatus ?? 200) < 400, status: over.callStatus ?? 200, json: { event_id: 'ev1' } });
    if (path === '/gradio_api/call/cutout/ev1') {
      return { ...reply({}), text: async () => over.sse ?? 'event: heartbeat\ndata: null\n\nevent: complete\ndata: [{"path": "/tmp/gradio/out/image.png", "url": "http://evil.example/x.png"}]\n\n' };
    }
    if (path === '/gradio_api/file=/tmp/gradio/out/image.png') return reply({ ok: (over.fileStatus ?? 200) < 400, status: over.fileStatus ?? 200 });
    return reply({ ok: false, status: 404 });
  });
  return { fetchMock: fetchMock as unknown as typeof fetch, calls };
}

describe('remoteSegment (Gradio HTTP API)', () => {
  it('uploads, calls the cutout endpoint, reads the event stream and returns the alpha', async () => {
    const { fetchMock, calls } = gradioServer();
    const phases: string[] = [];
    const out = await remoteSegment({ imageUrl: 'blob:photo', onProgress: (p: SegmentProgress) => phases.push(p.phase) }, baseDeps({ fetch: fetchMock }));
    expect(out.width).toBe(4);
    expect(out.height).toBe(3);
    expect(out.alpha).toBeInstanceOf(Uint8ClampedArray);
    expect(out.alpha).toHaveLength(12);
    expect(calls.map((c) => c.url.replace(API, ''))).toEqual([
      '/gradio_api/info',
      '/gradio_api/upload',
      '/gradio_api/call/cutout',
      '/gradio_api/call/cutout/ev1',
      '/gradio_api/file=/tmp/gradio/out/image.png',
    ]);
    const sent = (calls[1].init?.body as FormData).get('files') as File;
    expect(sent.type).toBe('image/jpeg');
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ data: [{ path: '/tmp/gradio/photo.jpg'.replace('/photo.jpg', '/abc/photo.jpg'), meta: { _type: 'gradio.FileData' } }] });
    // The output is fetched from the configured origin, never from the URL in the reply.
    expect(calls.map((c) => new URL(c.url).origin)).toEqual(calls.map(() => new URL(API).origin));
    expect(phases[0]).toBe('uploading');
    expect(phases.at(-1)).toBe('running');
  });

  it('shows "waking the server" while a sleeping Space answers nothing, then carries on', async () => {
    const { fetchMock, calls } = gradioServer({ infoAfter: 3 });
    const phases: string[] = [];
    await remoteSegment({ imageUrl: 'blob:p', onProgress: (p) => phases.push(p.phase) }, baseDeps({ fetch: fetchMock }));
    expect(phases).toContain('waking-server');
    expect(calls.filter((c) => c.url.endsWith('/gradio_api/info'))).toHaveLength(4);
  });

  it('times out with a clear error when the server never wakes', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }),
    );
    const err = await remoteSegment({ imageUrl: 'blob:p' }, baseDeps({ fetch: fetchMock as unknown as typeof fetch, timeoutMs: 60 })).catch((e) => e);
    expect(err).toBeInstanceOf(RemoteCutoutError);
    expect(err.code).toBe('timeout');
  });

  it('turns a non-200 answer into a server error (the caller keeps the normal photo)', async () => {
    const { fetchMock } = gradioServer({ callStatus: 503 });
    const err = await remoteSegment({ imageUrl: 'blob:p' }, baseDeps({ fetch: fetchMock })).catch((e) => e);
    expect(err).toBeInstanceOf(RemoteCutoutError);
    expect(err.code).toBe('server');
  });

  it('turns a Gradio error event into a server error', async () => {
    const { fetchMock } = gradioServer({ sse: 'event: error\ndata: null\n\n' });
    const err = await remoteSegment({ imageUrl: 'blob:p' }, baseDeps({ fetch: fetchMock })).catch((e) => e);
    expect(err.code).toBe('server');
  });

  it('refuses to run without a configured server', async () => {
    vi.stubEnv('VITE_CUTOUT_API_URL', '');
    const err = await remoteSegment({ imageUrl: 'blob:p' }, { encode: baseDeps().encode }).catch((e) => e);
    expect(err.code).toBe('not-configured');
  });

  it('parseGradioEvents takes the last complete or error event and ignores heartbeats', () => {
    expect(parseGradioEvents('event: heartbeat\ndata: null\n\nevent: complete\ndata: [1]\n\n')).toEqual({ event: 'complete', data: [1] });
    expect(parseGradioEvents('event: heartbeat\ndata: null\n\n')).toBeNull();
  });
});

describe('where the cut-out runs', () => {
  const desktop = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120', platform: 'Linux x86_64', maxTouchPoints: 0 };

  it('reads the server URL from VITE_CUTOUT_API_URL', () => {
    expect(cutoutApiUrl({ VITE_CUTOUT_API_URL: ` ${API}/ ` })).toBe(API);
    expect(cutoutApiUrl({ VITE_CUTOUT_API_URL: '' })).toBeNull();
    expect(cutoutApiUrl({ VITE_CUTOUT_API_URL: 'not a url' })).toBeNull();
  });

  it('classifies phones, tablets and low-memory devices', () => {
    expect(isPhoneClassDevice({ ...desktop, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(true);
    expect(isPhoneClassDevice({ ...desktop, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' })).toBe(true);
    expect(isPhoneClassDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
    expect(isPhoneClassDevice({ ...desktop, deviceMemory: 4 })).toBe(true);
    expect(isPhoneClassDevice({ ...desktop, deviceMemory: 8 })).toBe(false);
    expect(isPhoneClassDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
    expect(isPhoneClassDevice(desktop)).toBe(false);
  });

  it('server first, local only on desktop, nothing on a phone without a server', () => {
    const phone = { ...desktop, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
    const env = { VITE_CUTOUT_API_URL: API };
    expect(resolveCutoutMode({ env, nav: phone, hasHook: false })).toBe('server');
    expect(resolveCutoutMode({ env, nav: desktop, hasHook: false })).toBe('server');
    expect(resolveCutoutMode({ env: {}, nav: desktop, hasHook: false })).toBe('local');
    expect(resolveCutoutMode({ env: {}, nav: phone, hasHook: false })).toBe('unavailable');
    expect(resolveCutoutMode({ env, nav: phone, hasHook: true })).toBe('hook');
  });
});

describe('phone guard: the local model never loads on a phone or tablet', () => {
  const spoof = (ua: string, extra: { deviceMemory?: number } = {}) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
    if (extra.deviceMemory !== undefined) Object.defineProperty(navigator, 'deviceMemory', { value: extra.deviceMemory, configurable: true });
  };
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'deviceMemory');
  });

  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'],
    ['iPad', 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'],
    ['Android', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'],
  ])('%s without a server: segmentImage rejects and never imports the model library', async (_name, ua) => {
    vi.stubEnv('VITE_CUTOUT_API_URL', '');
    spoof(ua);
    const before = loads.transformers;
    await expect(segmentImage({ imageUrl: 'blob:photo' })).rejects.toMatchObject({ name: 'SegmentError', code: 'phone-unsupported' });
    await expect(realSegment({ imageUrl: 'blob:photo' })).rejects.toMatchObject({ code: 'phone-unsupported' });
    expect(loads.transformers).toBe(before);
  });

  it('a device reporting 4 GB or less memory is treated the same way', async () => {
    vi.stubEnv('VITE_CUTOUT_API_URL', '');
    spoof('Mozilla/5.0 (X11; Linux x86_64) Chrome/120', { deviceMemory: 4 });
    const before = loads.transformers;
    await expect(segmentImage({ imageUrl: 'blob:photo' })).rejects.toMatchObject({ code: 'phone-unsupported' });
    expect(loads.transformers).toBe(before);
  });

  it('with a server configured a phone uses the server, still not the local model', async () => {
    vi.stubEnv('VITE_CUTOUT_API_URL', API);
    spoof('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148');
    const fetchMock = vi.fn(async () => { throw new TypeError('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    const before = loads.transformers;
    // jsdom has no createImageBitmap, so the upload cannot even be encoded; what matters is that it stays on the server path.
    await expect(segmentImage({ imageUrl: 'blob:photo' })).rejects.toBeInstanceOf(RemoteCutoutError);
    expect(loads.transformers).toBe(before);
    vi.unstubAllGlobals();
  });
});
