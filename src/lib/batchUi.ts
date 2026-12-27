/**
 * How the photo batch sheet ("Sort into moments") is drawn. Temporary, so the
 * owner can compare: `?batchui=a|b`. Without the param (or any other value)
 * the sheet uses `a`, the recommended one.
 *
 * - `a`: "About today" is the app's composer field (mic inside, waveform while
 *   listening) with a real "Split into moments" button under it. Moments are
 *   written on the sheet, divided by a faint rule, photos in a 4-column grid.
 * - `b`: the split is the composer's own send button (one field, one action),
 *   and each moment sits on its own soft rounded fill, photos in a 3-column grid.
 */
export type BatchUi = 'a' | 'b';

export function getBatchUi(search: string = typeof window !== 'undefined' ? window.location.search : ''): BatchUi {
  try {
    return new URLSearchParams(search).get('batchui')?.toLowerCase() === 'b' ? 'b' : 'a';
  } catch {
    return 'a';
  }
}
