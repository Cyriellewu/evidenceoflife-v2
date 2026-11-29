import { trackEvent } from '@/lib/analytics';

/**
 * Client error reporting through the existing trackEvent (GA4 / Amplitude).
 * Sends `client_error` with a scrubbed, truncated message, the script file
 * basename + line:col and the route pathname. Never user content, never a
 * full URL. Best-effort: nothing here may throw into the app.
 */

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'boundary';

export const MAX_ERRORS_PER_PAGE_LOAD = 5;
export const MAX_MESSAGE_LENGTH = 200;

const EMAIL_RE = /[^\s@<>()"']+@[^\s@<>()"']+\.[^\s@<>()"']+/g;
// A query string or hash fragment inside a URL or path (tokens, ids, search text).
const QUERY_RE = /[?#][^\s)"']*/g;
const LONG_DIGITS_RE = /\d{6,}/g;
const QUOTED_RE = /"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”|「[^」]*」/g;
const NON_ASCII_RE = /[^\p{ASCII}]+/gu;

/** Redacts quoted text, non-ASCII text, emails, URL query strings / fragments and long digit runs, then truncates. */
export function scrubErrorMessage(raw: unknown): string {
  let text: string;
  try {
    text = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw ?? '');
  } catch {
    text = '';
  }
  return text
    .slice(0, 2000)
    // An error can quote the data it choked on (a database error echoing a
    // task title, a JSON parse error echoing the text). Engine messages are
    // plain English, so drop anything quoted and any non-ASCII run.
    .replace(QUOTED_RE, '[quoted]')
    .replace(NON_ASCII_RE, '[text]')
    .replace(EMAIL_RE, '[email]')
    .replace(QUERY_RE, '?[redacted]')
    .replace(LONG_DIGITS_RE, '[num]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
}

/** "app.abc123.js:10:5" from a script URL; no origin, path or query. */
export function formatErrorSource(file?: string | null, line?: number | null, col?: number | null): string | undefined {
  if (!file) return undefined;
  const base = file.split(/[?#]/)[0].split('/').filter(Boolean).pop();
  if (!base) return undefined;
  const pos = line ? `:${line}${col ? `:${col}` : ''}` : '';
  return `${base.slice(0, 80)}${pos}`;
}

let enabled = true;
let installed = false;
let sentCount = 0;
let lastMessage: string | null = null;

/** Turned off in the public demo, mirroring how other tracking is skipped. */
export function setErrorReportingEnabled(value: boolean) {
  enabled = value;
}

/** Test helper. */
export function resetErrorReporting() {
  enabled = true;
  sentCount = 0;
  lastMessage = null;
}

export function reportClientError(
  error: unknown,
  context: { kind?: ClientErrorKind; source?: string; boundary?: string } = {},
) {
  try {
    if (!enabled || sentCount >= MAX_ERRORS_PER_PAGE_LOAD) return;
    const message = scrubErrorMessage(error) || 'unknown';
    if (message === lastMessage) return;
    lastMessage = message;
    sentCount += 1;
    trackEvent('client_error', {
      kind: context.kind ?? 'error',
      message,
      source: context.source,
      route: typeof window !== 'undefined' ? window.location.pathname.slice(0, 100) : undefined,
      boundary: context.boundary?.slice(0, 60),
    });
  } catch {
    // The reporter must never throw.
  }
}

export function installErrorReporting() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event: ErrorEvent) => {
    reportClientError(event.error ?? event.message, {
      kind: 'error',
      source: formatErrorSource(event.filename, event.lineno, event.colno),
    });
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    reportClientError(event.reason, { kind: 'unhandledrejection' });
  });
}
