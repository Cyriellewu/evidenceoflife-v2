import { parseISO } from 'date-fns';
import { useDateLocale } from '@/hooks/useDateLocale';
import { useLanguage } from '@/hooks/useLanguage';

/** Month and year for a stamp's cancel ring, in the UI language. */
export function useStampDate() {
  const { lang } = useLanguage();
  const { formatDate } = useDateLocale();
  return (iso: string | null) => {
    if (!iso) return {} as { month?: string; year?: string };
    const d = parseISO(iso.slice(0, 10));
    if (Number.isNaN(d.getTime())) return {} as { month?: string; year?: string };
    return { month: formatDate(d, lang === 'zh' ? 'M月' : 'MMM'), year: formatDate(d, 'yyyy') };
  };
}
