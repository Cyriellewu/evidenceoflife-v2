/**
 * How loud the Calendar month view's type is. Temporary, so the owner can
 * compare: `?calType=quiet|compact|classic` (default `quiet`). Read once per load.
 * Only the month view changes; Day, Week and Year are untouched. Photo prints keep their size in all three.
 *
 * - `quiet` (Apple Calendar's month as the reference): one small header line
 *   ("2026年 12月", year muted, month in ink, same size), no chevrons on a phone,
 *   small bold day numbers, weekends muted, today a filled accent circle,
 *   the picked day a filled ink circle, a hairline above each week, events as a
 *   short colour bar, a day's photo stack under its number. The day section has
 *   no date heading or arrows on a phone (the grid already shows the day).
 * - `compact`: the journal marks (hand-drawn ring, underline, doodles, date on
 *   the print corner) kept, but on the same small type: one small header line,
 *   no chevrons on a phone, no day heading or arrows on a phone, tighter rows.
 * - `classic`: the month as it was before (big title with underline, chevrons,
 *   "‹ 12月21日 周一 ›" heading over the day).
 */
export type CalendarType = 'quiet' | 'compact' | 'classic';

export const DEFAULT_CALENDAR_TYPE: CalendarType = 'quiet';

export function getCalendarType(search: string = typeof window !== 'undefined' ? window.location.search : ''): CalendarType {
  try {
    const raw = new URLSearchParams(search).get('calType')?.toLowerCase();
    return raw === 'quiet' || raw === 'compact' || raw === 'classic' ? raw : DEFAULT_CALENDAR_TYPE;
  } catch {
    return DEFAULT_CALENDAR_TYPE;
  }
}
