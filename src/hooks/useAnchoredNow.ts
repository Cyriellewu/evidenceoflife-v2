import { useAuth } from '@/hooks/useAuth';
import { anchoredToday } from '@/lib/demoAnchor';

/**
 * The app's "now". The public demo is frozen on its pinned day
 * (`DEMO_DAY_STR`, noon), so deadlines, the activity heatmap and Recent agree
 * with the Day page; signed-in use gets the real clock on every render.
 */
export function useAnchoredNow(): Date {
  const { isDemo } = useAuth();
  return anchoredToday(isDemo);
}
