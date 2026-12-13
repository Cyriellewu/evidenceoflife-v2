/** "8:00 AM" style clock text for a wall-clock hour and minute. */
export function fmt12(h: number, m: number): string {
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
