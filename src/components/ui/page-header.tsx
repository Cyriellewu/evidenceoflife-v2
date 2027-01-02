import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: ReactNode;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  leading?: ReactNode;
  right?: ReactNode;
  secondaryRow?: ReactNode;
  variant?: 'sheet' | 'page';
  titleAs?: 'h1' | 'h2';
  /** Replaces the variant's title size recipe (e.g. `text-headline` for a full-screen sheet). */
  titleClassName?: string;
  className?: string;
}

export function PageHeader({
  title,
  eyebrow,
  subtitle,
  leading,
  right,
  secondaryRow,
  variant = 'page',
  titleAs,
  titleClassName,
  className,
}: PageHeaderProps) {
  const isSheet = variant === 'sheet';
  const TitleTag = titleAs ?? (isSheet ? 'h2' : 'h1');

  return (
    <div
      className={cn(
        'flex-shrink-0',
        isSheet
          ? // Sheet pages (Notes, Upcoming, Postmarks) are rendered in the main area like
            // Calendar and Map: no close button to reserve room for, same type as their title.
            'px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top))] md:pt-5'
          : 'px-5 pt-5 pb-4',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {leading && <div className="flex-shrink-0">{leading}</div>}
          <div className="min-w-0">
            {eyebrow && (
              <p className="font-handwriting text-subhead text-muted-foreground">
                {eyebrow}
              </p>
            )}
            <TitleTag
              className={cn(
                'truncate text-foreground',
                titleClassName
                  ?? (isSheet
                    ? 'font-display text-title3 leading-none lg:text-title2'
                    : 'mt-0.5 font-display text-title1 leading-none'),
              )}
            >
              {title}
            </TitleTag>
            {subtitle && (
              <p
                className={cn(
                  'text-muted-foreground',
                  isSheet ? 'mt-1 text-footnote' : 'mt-1.5 text-footnote',
                )}
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {right && <div className="flex flex-shrink-0 items-center gap-2">{right}</div>}
      </div>
      {secondaryRow && <div className={cn(isSheet ? 'mt-3' : 'mt-4')}>{secondaryRow}</div>}
    </div>
  );
}
