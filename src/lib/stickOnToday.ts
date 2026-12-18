import { anchoredTodayStr } from '@/lib/demoAnchor';

type Draft = { text: string; photos: string[]; tags: string[] };
type Written = { id: string } | false | null | undefined | void;

/**
 * The food wheel's "Stick on today": writes the dish as one moment dated today
 * (the real date, or the demo's pinned day), then hands its id to `showInRecap`
 * so the app can close the wheel and open today's Recap on it. The jump only
 * happens when a moment was really written; a failed write changes nothing.
 */
export async function stickOnToday<T extends Written>(
  draft: Draft,
  deps: {
    addMoment: (data: Draft & { date: string }) => Promise<T>;
    landingDemoMode: boolean;
    showInRecap: (momentId: string) => void;
  },
): Promise<T> {
  const moment = await deps.addMoment({ ...draft, date: anchoredTodayStr(deps.landingDemoMode) });
  if (moment && typeof moment === 'object' && 'id' in moment) deps.showInRecap(moment.id);
  return moment;
}
