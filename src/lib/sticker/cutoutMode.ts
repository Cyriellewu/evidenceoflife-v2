// Where the cut-out runs. Kept free of the ML library and of segment.ts so the
// UI can ask before anything heavy is loaded.
//
//   server       a cut-out server (VITE_CUTOUT_API_URL), the path for every device
//   local        the in-browser model, desktop-class devices only
//   unavailable  a phone or tablet with no server: the model must never load there
//   hook         dev/test only: window.__EOL_STICKER_SEGMENT__ stands in for the model

export type CutoutMode = 'server' | 'local' | 'unavailable' | 'hook';

type NavLike = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> & { deviceMemory?: number };

/**
 * Phones and tablets (iOS, iPadOS, Android) and low-memory devices. The local
 * model needs far more memory than iOS Safari gives a tab; it crashes the page.
 */
export function isPhoneClassDevice(nav: NavLike | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (!nav) return false;
  if (/iPhone|iPad|iPod|Android/i.test(nav.userAgent || '')) return true;
  // iPadOS Safari reports a Mac user agent; a touch screen gives it away.
  if (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return true;
  return typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
}

/** The configured cut-out server origin without a trailing slash, or null. */
export function cutoutApiUrl(env: Record<string, string | undefined> = import.meta.env): string | null {
  const raw = (env.VITE_CUTOUT_API_URL || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(raw) ? raw : null;
}

export function resolveCutoutMode(
  opts: { env?: Record<string, string | undefined>; nav?: NavLike; hasHook?: boolean } = {},
): CutoutMode {
  const hasHook = opts.hasHook ?? (import.meta.env.DEV && typeof window !== 'undefined' && !!window.__EOL_STICKER_SEGMENT__);
  if (hasHook) return 'hook';
  if (cutoutApiUrl(opts.env)) return 'server';
  return isPhoneClassDevice(opts.nav) ? 'unavailable' : 'local';
}
