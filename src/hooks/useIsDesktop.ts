import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)'; // Tailwind `lg`

const read = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;

/** True at Tailwind's `lg` width and up. Read synchronously so the first render is already right. */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState<boolean>(read);
  useEffect(() => {
    const mql = window.matchMedia(QUERY);
    const onChange = () => setDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    onChange();
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return desktop;
}
