/** Wait (briefly) for the typewriter face; the canvas falls back to monospace if it never arrives. */
export async function loadPostcardFonts(timeoutMs = 2000): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const wait = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('32px "Special Elite"'),
        document.fonts.load('32px "LXGW WenKai TC"', '地点日期'),
        document.fonts.load('600 32px "Source Serif 4"'),
      ]),
      wait,
    ]);
  } catch {
    /* fall back to the system monospace */
  }
}
