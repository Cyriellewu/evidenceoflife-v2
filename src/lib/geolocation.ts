import type { GeoCoords } from '@/lib/geoCoords';
import { readCachedGeoCoords, writeCachedGeoCoords } from '@/lib/geoCoords';

export type GeoErrorKind =
  | 'unsupported'
  | 'insecure'
  | 'permission'
  | 'unavailable'
  | 'timeout'
  | 'unknown';

export class GeoPositionError extends Error {
  kind: GeoErrorKind;
  constructor(kind: GeoErrorKind, message?: string) {
    super(message || kind);
    this.kind = kind;
    this.name = 'GeoPositionError';
  }
}

/** Classify browser GeolocationPositionError (and our wrappers). */
export function classifyGeoError(err: unknown): GeoErrorKind {
  if (err instanceof GeoPositionError) return err.kind;
  if (typeof err === 'object' && err && 'code' in err) {
    const code = Number((err as { code: number }).code);
    // 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT
    if (code === 1) return 'permission';
    if (code === 2) return 'unavailable';
    if (code === 3) return 'timeout';
  }
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  if (/permission|denied|secure|only secure/i.test(msg)) return 'permission';
  if (/timeout/i.test(msg)) return 'timeout';
  if (/unavailable|not supported/i.test(msg)) return 'unavailable';
  return 'unknown';
}

export function geoErrorMessage(kind: GeoErrorKind, lang: string): string {
  const zh = lang.startsWith('zh');
  switch (kind) {
    case 'permission':
      return zh
        ? '定位权限被拒绝。请在系统设置里允许此网站使用位置，然后重试。'
        : 'Location permission denied. Allow it in Settings, then try again.';
    case 'timeout':
      return zh
        ? '定位超时。请到开阔处重试，或先搜索地点名称。'
        : 'Location timed out. Try again outdoors, or search by place name.';
    case 'insecure':
      return zh
        ? '当前页面不是安全连接，浏览器不允许定位。'
        : 'This page is not a secure context, so location is blocked.';
    case 'unsupported':
      return zh ? '此浏览器不支持定位。' : 'This browser does not support location.';
    case 'unavailable':
      return zh
        ? '暂时无法确定位置。请稍后重试，或直接搜索地点。'
        : 'Could not determine your position. Retry later, or search by name.';
    default:
      return zh
        ? '无法获取位置。请重试，或直接搜索地点名称。'
        : 'Could not get your location. Retry, or search by place name.';
  }
}

const CACHED_OPTS: PositionOptions = {
  enableHighAccuracy: false,
  // Prefer a recent fix — iOS often returns instantly from Wi‑Fi cache.
  maximumAge: 5 * 60_000,
  timeout: 12_000,
};

const FRESH_OPTS: PositionOptions = {
  // A user-initiated retry must not reuse the failed reading that iOS Safari
  // can retain after the website permission changes in Settings. Only this
  // explicit (user-tap) path asks for high accuracy; effects never do.
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 18_000,
};

/** Good enough: stop refining once a fix is this tight (metres). */
export const GOOD_ACCURACY_M = 50;
/** Longest we keep refining a user-tapped fix. */
export const REFINE_MS = 8_000;
/** Longest a whole getGeoPosition call may take, retries included. */
export const GEO_TOTAL_MS = 30_000;

/** Fixes looser than this are not cached for the session. */
export const MAX_CACHE_ACCURACY_M = 150;

/** Coordinates plus the reported accuracy radius in metres, when known. */
export type GeoFix = GeoCoords & { accuracy?: number };

function requestPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new GeoPositionError('unsupported'));
      return;
    }
    // Geolocation requires a secure context (https / localhost).
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      reject(new GeoPositionError('insecure'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function toFix(pos: GeolocationPosition): GeoFix {
  const fix: GeoFix = { lat: pos.coords.latitude, lng: pos.coords.longitude };
  const acc = pos.coords.accuracy;
  if (typeof acc === 'number' && Number.isFinite(acc)) fix.accuracy = acc;
  return fix;
}

/**
 * Keep the best fix from watchPosition until it is <= GOOD_ACCURACY_M or
 * REFINE_MS passes. Always clears the watch; never rejects (keeps `first`).
 */
function refineWithWatch(first: GeoFix): Promise<GeoFix> {
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  if (!geo || typeof geo.watchPosition !== 'function') return Promise.resolve(first);
  return new Promise((resolve) => {
    let best = first;
    let done = false;
    let watchId: number | null = null;
    const timer = setTimeout(() => finish(), REFINE_MS);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (watchId != null) geo.clearWatch(watchId);
      resolve(best);
    }
    try {
      watchId = geo.watchPosition(
        (pos) => {
          const fix = toFix(pos);
          if (fix.accuracy != null && (best.accuracy == null || fix.accuracy < best.accuracy)) best = fix;
          if (best.accuracy != null && best.accuracy <= GOOD_ACCURACY_M) finish();
        },
        () => finish(),
        { enableHighAccuracy: true, maximumAge: 0, timeout: REFINE_MS },
      );
      // The callback may have fired synchronously before watchId was assigned.
      if (done) geo.clearWatch(watchId);
    } catch {
      finish();
    }
  });
}

async function resolveFix(options: PositionOptions, refine: boolean): Promise<GeoFix> {
  let fix = toFix(await requestPosition(options));
  if (refine && fix.accuracy != null && fix.accuracy > GOOD_ACCURACY_M) {
    fix = await refineWithWatch(fix);
  }
  // Don't poison the session cache with a coarse (cell / IP-grade) fix.
  if (fix.accuracy == null || fix.accuracy <= MAX_CACHE_ACCURACY_M) {
    writeCachedGeoCoords({ lat: fix.lat, lng: fix.lng });
  }
  return fix;
}

/**
 * iOS-friendly getCurrentPosition:
 * 1) return session cache when allowed
 * 2) try a cache-friendly GPS read
 * 3) one fresh retry on transient failures, including a stale iOS permission
 *    callback after the user has just changed Safari Settings
 *
 * The forced (user-tap) path asks for high accuracy and refines with a short
 * watchPosition; background callers keep the cheap low-accuracy behaviour.
 * Never conflates timeout with permission denial.
 */
export async function getGeoPosition(opts?: {
  force?: boolean;
  allowCache?: boolean;
}): Promise<GeoFix> {
  const allowCache = opts?.allowCache !== false;
  const force = opts?.force === true;

  if (!force && allowCache) {
    const cached = readCachedGeoCoords();
    if (cached) return cached;
  }

  // Hard cap: iOS can leave a request unanswered (no success, no error), which
  // kept "Locating…" spinning forever. Give up as a timeout instead.
  let capTimer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<never>((_, reject) => {
    capTimer = setTimeout(() => reject(new GeoPositionError('timeout')), GEO_TOTAL_MS);
  });
  try {
    return await Promise.race([locate(force), cap]);
  } finally {
    clearTimeout(capTimer);
  }
}

async function locate(force: boolean): Promise<GeoFix> {
  try {
    return await resolveFix(force ? FRESH_OPTS : CACHED_OPTS, force);
  } catch (err) {
    const kind = classifyGeoError(err);
    // A permission callback is normally final. On an explicit user retry,
    // however, iOS Safari can deliver one stale PERMISSION_DENIED result after
    // the site was changed to Allow in Settings. Ask the browser once more;
    // never loop or retry silent/background requests.
    const shouldRetry =
      kind === 'timeout'
      || kind === 'unavailable'
      || kind === 'unknown'
      || (force && kind === 'permission');
    if (shouldRetry) {
      try {
        return await resolveFix(
          force ? FRESH_OPTS : { ...FRESH_OPTS, enableHighAccuracy: false },
          force,
        );
      } catch (retryErr) {
        throw new GeoPositionError(classifyGeoError(retryErr));
      }
    }
    throw new GeoPositionError(kind);
  }
}
