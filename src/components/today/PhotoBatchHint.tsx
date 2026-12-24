import { useLanguage } from '@/hooks/useLanguage';

const LINK = 'inline-flex min-h-9 items-center px-1 font-handwriting text-subhead text-foreground/85 underline decoration-primary/60 underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-sm';

/** The quiet line under the composer's photos when a pick looks like several moments. */
export function PhotoBatchHint({ count, onSort }: { count: number; onSort: () => void }) {
  const { t } = useLanguage();
  return (
    <div data-testid="photo-batch-hint" className="flex flex-wrap items-baseline gap-x-2 px-2.5 pt-1 text-footnote text-muted-foreground">
      <span>{t('batch.offer').replace('{n}', String(count))}</span>
      <button type="button" data-testid="photo-batch-sort" onClick={onSort} className={LINK}>
        {t('batch.offerAction')}
      </button>
    </div>
  );
}
