import { ReactNode, createContext, useContext } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/use-mobile';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';

/**
 * True when the page's title is already shown in the phone top bar (Index
 * renders these views as pages and puts the Deadlines / Habits switcher
 * there). The in-page title and subtitle then hide; secondary rows stay.
 */
export const PageTitleInTopBarContext = createContext(false);

export function SheetHeader({
  title,
  subtitle,
  right,
  secondaryRow,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  secondaryRow?: ReactNode;
  className?: string;
}) {
  const titleInTopBar = useContext(PageTitleInTopBarContext);
  if (titleInTopBar) {
    return secondaryRow || right ? (
      <div className="flex items-center gap-2 px-4 pb-1 pt-2">
        <div className="min-w-0 flex-1">{secondaryRow}</div>
        {right}
      </div>
    ) : null;
  }
  return (
    <PageHeader
      variant="sheet"
      title={title}
      subtitle={subtitle}
      right={right}
      secondaryRow={secondaryRow}
      className={className}
    />
  );
}

export function SheetEmptyState({
  icon,
  title,
  hint,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return <EmptyState variant="centered" icon={icon} title={title} hint={hint} className={className} />;
}

/*
 * The one modal sheet (pm audit #37). Phone: a bottom drawer with a grab
 * handle (swipe down, Esc or a tap above it closes). Desktop: the same content
 * in a centred dialog. Both: the header row is the title on the left
 * (`text-headline`) and a borderless × on the right, then the content, which
 * scrolls inside, then an optional footer holding the one primary pill. The
 * height fits the content. Radix / vaul give the focus trap, Esc and the open
 * state the floating timer pill steps aside for (`timerPillCover.ts`); the
 * Drawer / Dialog roots make Back close it.
 */
const SheetShellKind = createContext<'drawer' | 'dialog'>('dialog');

/** The sheet's title for screen readers and the header; the right primitive for drawer or dialog. */
export function SheetShellTitle({ className, children, ...rest }: { className?: string; children: ReactNode; 'data-testid'?: string }) {
  const Title = useContext(SheetShellKind) === 'drawer' ? DrawerTitle : DialogTitle;
  return <Title className={cn('text-foreground', className)} {...rest}>{children}</Title>;
}

/** Header row: title left (`text-headline`, wraps, never cut), borderless × right. */
export function SheetShellHeader({
  title,
  closeLabel,
  closeDisabled,
  closeTestId,
  titleTestId,
}: {
  title: ReactNode;
  closeLabel?: string;
  closeDisabled?: boolean;
  closeTestId?: string;
  titleTestId?: string;
}) {
  const { lang } = useLanguage();
  const Close = useContext(SheetShellKind) === 'drawer' ? DrawerClose : DialogClose;
  return (
    <div data-testid="sheet-shell-header" className="flex flex-shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-3">
      <SheetShellTitle data-testid={titleTestId} className="min-w-0 break-words text-headline">{title}</SheetShellTitle>
      <Close asChild>
        <button
          type="button"
          data-testid={closeTestId}
          disabled={closeDisabled}
          aria-label={closeLabel ?? (lang === 'zh' ? '关闭' : 'Close')}
          className="-mr-2.5 inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          <X size={20} aria-hidden />
        </button>
      </Close>
    </div>
  );
}

export interface SheetShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** Header title. Leave out to draw the header yourself (SheetShellHeader) or not at all (then render a SheetShellTitle, e.g. sr-only). */
  title?: ReactNode;
  /** Accessible name when the title is not plain text (or there is no visible title). */
  label?: string;
  closeLabel?: string;
  closeDisabled?: boolean;
  closeTestId?: string;
  titleTestId?: string;
  /** Sticky foot under the scrolling content: the one primary pill. */
  footer?: ReactNode;
  testId?: string;
  backdropTestId?: string;
  className?: string;
  bodyClassName?: string;
  /** Desktop dialog width. */
  desktopWidthClassName?: string;
}

export function SheetShell({
  open,
  onOpenChange,
  children,
  title,
  label,
  closeLabel,
  closeDisabled,
  closeTestId,
  titleTestId,
  footer,
  testId,
  backdropTestId,
  className,
  bodyClassName,
  desktopWidthClassName = 'w-[min(440px,calc(100vw-2rem))]',
}: SheetShellProps) {
  const isMobile = useIsMobile();
  const inner = (
    <>
      {title !== undefined && (
        <SheetShellHeader title={title} closeLabel={closeLabel} closeDisabled={closeDisabled} closeTestId={closeTestId} titleTestId={titleTestId} />
      )}
      <div data-testid="sheet-shell-body" className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', bodyClassName)}>
        {children}
      </div>
      {footer && <div data-testid="sheet-shell-footer" className="flex-shrink-0 px-5 pt-3">{footer}</div>}
    </>
  );

  if (isMobile) {
    return (
      <SheetShellKind.Provider value="drawer">
        <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
          <DrawerContent
            data-testid={testId}
            aria-label={label}
            aria-describedby={undefined}
            className={cn('z-[200] max-h-[90dvh] rounded-t-[22px] border-border/60 bg-[hsl(var(--toolbar-background))] pb-[max(0.75rem,env(safe-area-inset-bottom))] outline-none', className)}
            overlayClassName="z-[190] bg-black/50"
          >
            {inner}
          </DrawerContent>
        </Drawer>
      </SheetShellKind.Provider>
    );
  }
  return (
    <SheetShellKind.Provider value="dialog">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay data-testid={backdropTestId} className="z-[190] bg-black/50 backdrop-blur-none data-[state=open]:duration-medium data-[state=closed]:duration-small" />
          <DialogPrimitive.Content
            data-testid={testId}
            aria-label={label}
            aria-describedby={undefined}
            className={cn(
              'fixed left-1/2 top-1/2 z-[200] flex max-h-[85dvh] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border/60 bg-[hsl(var(--toolbar-background))] pb-3 outline-none',
              // Fade and scale in place. animate-in's keyframe starts from its own translate
              // (0 unless set), which overrode the -50% centring and flew the card in from
              // the lower right; starting it at -50%/-50% keeps it centred the whole way.
              'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-1/2 data-[state=open]:duration-medium data-[state=open]:ease-standard',
              'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-1/2 data-[state=closed]:duration-small data-[state=closed]:ease-exit',
              desktopWidthClassName,
              className,
            )}
          >
            {inner}
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </SheetShellKind.Provider>
  );
}
