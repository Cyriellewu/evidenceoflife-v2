import { beforeEach, describe, expect, it, vi } from 'vitest';

const trackEvent = vi.fn();
vi.mock('@/lib/analytics', () => ({ trackEvent: (...a: unknown[]) => trackEvent(...a) }));

import {
  MAX_ERRORS_PER_PAGE_LOAD,
  formatErrorSource,
  reportClientError,
  resetErrorReporting,
  scrubErrorMessage,
  setErrorReportingEnabled,
} from '@/lib/errorReporting';

beforeEach(() => {
  trackEvent.mockClear();
  resetErrorReporting();
});

describe('scrubErrorMessage', () => {
  it('redacts emails, query strings and long digit runs', () => {
    const out = scrubErrorMessage('fail for jane.doe@example.com at https://x.co/a?token=abc&id=1 code 1234567890');
    expect(out).not.toContain('jane');
    expect(out).not.toContain('token');
    expect(out).not.toContain('1234567890');
    expect(out).toContain('[email]');
  });
  it('truncates to 200 chars', () => {
    expect(scrubErrorMessage('x'.repeat(500)).length).toBe(200);
  });
  it('accepts Errors and non-strings', () => {
    expect(scrubErrorMessage(new Error('boom'))).toBe('boom');
    expect(scrubErrorMessage(undefined)).toBe('');
  });
});

describe('formatErrorSource', () => {
  it('keeps only basename and line:col', () => {
    expect(formatErrorSource('https://app.example.com/assets/index-ab12.js?v=1', 10, 5)).toBe('index-ab12.js:10:5');
    expect(formatErrorSource(undefined, 1, 1)).toBeUndefined();
  });
});

describe('reportClientError', () => {
  it('sends client_error with enum kind and route pathname only', () => {
    window.history.pushState({}, '', '/app?secret=1');
    reportClientError(new Error('oops'), { kind: 'boundary', boundary: 'MapView' });
    expect(trackEvent).toHaveBeenCalledWith('client_error', expect.objectContaining({
      kind: 'boundary', message: 'oops', route: '/app', boundary: 'MapView',
    }));
  });
  it('never repeats the same message twice in a row', () => {
    reportClientError('a');
    reportClientError('a');
    reportClientError('b');
    reportClientError('a');
    expect(trackEvent).toHaveBeenCalledTimes(3);
  });
  it('caps at 5 per page load', () => {
    for (let i = 0; i < 20; i++) reportClientError(`err ${i}`);
    expect(trackEvent).toHaveBeenCalledTimes(MAX_ERRORS_PER_PAGE_LOAD);
  });
  it('is silent when disabled (demo) and never throws', () => {
    setErrorReportingEnabled(false);
    reportClientError('x');
    expect(trackEvent).not.toHaveBeenCalled();
    setErrorReportingEnabled(true);
    trackEvent.mockImplementationOnce(() => { throw new Error('analytics down'); });
    expect(() => reportClientError('y')).not.toThrow();
  });

  it('never forwards text the error quoted, or non-English text', async () => {
    const { scrubErrorMessage } = await import('@/lib/errorReporting');
    expect(scrubErrorMessage('duplicate key value violates constraint (title)=("call my therapist")')).not.toContain('therapist');
    expect(scrubErrorMessage("Unexpected token in JSON 'my private note'")).not.toContain('private');
    expect(scrubErrorMessage('Failed to save 给妈妈打电话 moment')).toBe('Failed to save [text] moment');
    expect(scrubErrorMessage("Cannot read properties of undefined (reading 'title')")).toBe('Cannot read properties of undefined (reading [quoted])');
  });
});
