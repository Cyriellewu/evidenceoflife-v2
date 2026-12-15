import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { DoodleProfile, NavDoodleIcon } from '@/components/DoodleIcons';
import { TabType } from '@/types';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import { useDues } from '@/hooks/useDues';
import { format } from 'date-fns';
import { NavLabel } from '@/components/NavLabel';
import { DoodleWavyLine } from '@/components/DoodleCircle';
import { DoodleRule } from '@/components/DoodleDivider';
import { StorageImage } from '@/components/StorageImage';
import { SHEET_KEYS_BY_TAB, sheetGroups, sheetItemText, tabConfig, type SheetKey, NAV_TINT } from '@/components/navConfig';

interface SideNavProps {
  activeTab: TabType;
  activeSheet?: SheetKey | null;
  onTabChange: (tab: TabType) => void;
  /** `rail` = desktop strip; `panel` = always-expanded drawer body (phone menu). */
  variant?: 'rail' | 'panel';
}

const TAB_ORDER_KEY = 'side-nav-tab-order';

export function SideNav({ activeTab, activeSheet, onTabChange, variant = 'rail' }: SideNavProps) {
  const { t, lang } = useLanguage();
  const { profile } = useProfile();
  const { dues } = useDues();
  const isPanel = variant === 'panel';
  const [expanded, setExpanded] = useState(isPanel);
  const [logoVisible, setLogoVisible] = useState(true);
  const [draggedTab, setDraggedTab] = useState<TabType | null>(null);
  const [tabOrder, setTabOrder] = useState<TabType[]>(() => {
    try {
      const raw = localStorage.getItem(TAB_ORDER_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const validIds = tabConfig.map((tab) => tab.id);
      if (Array.isArray(parsed) && validIds.every((id) => parsed.includes(id))) {
        return parsed as TabType[];
      }
    } catch {
      return tabConfig.map((tab) => tab.id);
    }
    return tabConfig.map((tab) => tab.id);
  });
  const sideNavRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (isPanel) setExpanded(true);
  }, [isPanel]);

  useEffect(() => {
    if (!expanded || isPanel) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (sideNavRef.current && !sideNavRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [expanded, isPanel]);
  const displayName = profile?.display_name?.trim() || 'Demo User';
  const validTimedDues = dues.filter((due) => {
    if (due.is_completed || !due.due_date) return false;
    const parsed = new Date(due.due_date).getTime();
    return Number.isFinite(parsed);
  });
  const nextDue = validTimedDues
    .sort((a, b) => new Date(a.due_date!).getTime() - new Date(b.due_date!).getTime())[0];

  useEffect(() => {
    localStorage.setItem(TAB_ORDER_KEY, JSON.stringify(tabOrder));
  }, [tabOrder]);

  const nextDueDateLabel = nextDue?.due_date
    ? (() => {
        const parsed = new Date(nextDue.due_date);
        if (!Number.isFinite(parsed.getTime())) return null;
        return `${format(parsed, 'MMM d')} · ${format(parsed, 'h:mma').toLowerCase()}`;
      })()
    : null;
  const nextDueRemainingLabel = nextDue?.due_date
    ? (() => {
        const parsed = new Date(nextDue.due_date);
        if (!Number.isFinite(parsed.getTime())) return null;
        const diffMs = parsed.getTime() - Date.now();
        if (diffMs <= 0) return 'due now';
        const diffMin = Math.ceil(diffMs / 60000);
        const days = Math.floor(diffMin / 1440);
        const hours = Math.floor((diffMin % 1440) / 60);
        if (days >= 1) return `${days}${days === 1 ? ' day' : ' days'} left`;
        if (hours >= 1) return `${hours}h left`;
        return `${diffMin}m left`;
      })()
    : null;
  // Desktop rail, expanded: larger, darker type + icons (phone drawer and collapsed rail unchanged).
  const big = expanded && !isPanel;
  const orderedTabs = tabOrder
    .map((id) => tabConfig.find((tab) => tab.id === id))
    .filter((tab): tab is (typeof tabConfig)[number] => Boolean(tab));

  return (
    <aside
      ref={sideNavRef}
      className={cn(
        'relative border-border transition-[width] duration-200 ease-out',
        isPanel
          ? 'flex w-full flex-col border-0 bg-transparent'
          : // Phone layout uses a hamburger drawer (MobileNavChrome) — keep the
            // permanent rail out of the flex flow so content is full-bleed.
            'nav-paper hidden md:block flex-shrink-0 border-r border-transparent bg-[hsl(var(--surface-contrast))]',
        !isPanel && (expanded ? 'w-[268px]' : 'w-[52px]'),
      )}
    >
      {!isPanel && (
        // The right edge is drawn by hand, not ruled: a wobbly pen line instead of a straight border.
        <DoodleWavyLine
          animate={false}
          waveLength={120}
          strokeWidth={1.4}
          color="hsl(var(--foreground) / 0.2)"
          className="inset-y-0 right-0 z-10 w-2 translate-x-1/2"
        />
      )}
      <div className={cn(
        'flex flex-col',
        isPanel ? 'py-0.5' : 'sticky top-0 h-screen py-2.5',
      )}>
        {!isPanel && (
        <div className={cn(expanded ? 'px-1.5' : 'px-2')}>
          <button
            onClick={() => {
              setExpanded((prev) => !prev);
            }}
            className={cn(
              'flex w-full items-center rounded-[12px] transition-colors',
              expanded ? 'h-14' : 'h-10',
              expanded ? 'relative justify-between gap-2 px-2' : 'justify-center',
            )}
            title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <span className={cn(
              'flex items-center justify-center rounded-[10px]',
              expanded ? 'h-12 w-12' : 'h-11 w-11'
            )}>
              {logoVisible ? (
                <span onError={() => setLogoVisible(false) as never}>
                  <BrandLogo
                    variant="mark"
                    alt="Evidence of life"
                    className={big ? 'h-10 w-10' : 'h-8 w-8'}
                  />
                </span>
              ) : (
                <span className="text-caption leading-none text-[hsl(var(--text-soft))]">◌</span>
              )}
            </span>
            {expanded && (
              <span className="flex min-w-0 flex-1 items-center justify-between gap-1.5">
                <span
                  data-testid="sidenav-wordmark"
                  className="font-brand min-w-0 flex-1 text-title1 font-normal text-foreground leading-none truncate"
                >
                  Evidence of life
                </span>
                <ChevronRight size={14} className="text-muted-foreground" />
              </span>
            )}
          </button>
        </div>
        )}

        <nav className={cn(
          'flex flex-col',
          isPanel ? 'mt-0.5 gap-0 px-1.5 pb-1.5' : 'mt-3 gap-1',
          !isPanel && (expanded ? 'px-1.5' : 'px-2'),
        )}>
          {/* Daily loop: full-page core surfaces (plan → live → capture → revisit) */}
          {expanded && (
            <span className={cn(
              isPanel ? 'text-caption font-semibold text-muted-foreground/70' : 'text-footnote font-semibold text-muted-foreground',
              isPanel ? 'mb-1 mt-1 px-2.5' : 'mb-0.5 px-3',
            )}>
              {t('sidenav.dailyLoop')}
            </span>
          )}
          {/* Primary nav tabs */}
          {orderedTabs.map(({ id, icon: Icon, labelKey }, index) => (
            <button
              key={id}
              draggable={expanded && !isPanel}
              onClick={() => onTabChange(id)}
              onDragStart={() => setDraggedTab(id)}
              onDragOver={(e) => {
                if (!expanded || isPanel) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!draggedTab || draggedTab === id) return;
                setTabOrder((prev) => {
                  const sourceIndex = prev.indexOf(draggedTab);
                  const targetIndex = prev.indexOf(id);
                  if (sourceIndex < 0 || targetIndex < 0) return prev;
                  const next = [...prev];
                  const [moved] = next.splice(sourceIndex, 1);
                  next.splice(targetIndex, 0, moved);
                  return next;
                });
                setDraggedTab(null);
              }}
              onDragEnd={() => setDraggedTab(null)}
              title={t(labelKey)}
              aria-current={activeTab === id ? 'page' : undefined}
              className={cn(
                'relative flex items-center rounded-[10px] transition-colors',
                isPanel ? 'h-10 w-full justify-start gap-2.5 px-2.5' : (big ? 'h-12' : 'h-10'),
                !isPanel && (expanded ? 'w-full justify-start gap-2.5 px-3' : 'w-10 justify-center self-center'),
                expanded && !isPanel && 'cursor-grab active:cursor-grabbing',
                NAV_TINT[id],
                draggedTab === id && 'opacity-60',
                // Expanded: the active row gets a soft tinted fill (no underline).
                expanded
                  ? (activeTab === id
                    ? 'bg-primary/10 text-foreground'
                    : 'text-foreground hover:bg-black/[0.03] dark:hover:bg-[hsl(var(--surface-soft-hover))]')
                  : activeTab === id
                    ? 'bg-primary/12 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-black/[0.04] dark:hover:bg-[hsl(var(--surface-soft-hover))]',
              )}
            >
              {activeTab === id && !expanded && (
                <span
                  aria-hidden
                  className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 -translate-x-1.5 rounded-full bg-primary"
                />
              )}
              <NavDoodleIcon icon={Icon} active={activeTab === id} size={big ? 24 : 20} strokeWidth={activeTab === id ? 2.2 : 1.85} style={{ color: 'hsl(var(--nav-tint, currentColor))' }} />
              {expanded && (
                <NavLabel active={activeTab === id} variant={index} className={cn('font-normal text-inherit', big ? 'text-title3' : 'text-headline')}>
                  {t(labelKey)}
                </NavLabel>
              )}
            </button>
          ))}

          {/* Utility library: sheet openers grouped by role (Evidence / Obligations) */}
          {expanded ? (
            <div className={cn(isPanel ? 'mt-1.5 space-y-1.5' : 'mt-4 space-y-3')}>
              <DoodleRule variant={1} className="text-foreground/25" />
              {sheetGroups.map((group) => (
                <div key={group.labelKey}>
                  <span className={cn(
                    'mb-0.5 block',
                    isPanel ? 'text-caption font-semibold text-muted-foreground/70' : 'text-footnote font-semibold text-muted-foreground',
                    isPanel ? 'mt-1 px-2.5' : 'px-3',
                  )}>
                    {t(group.labelKey)}
                  </span>
                  <div className="space-y-0.5">
                    {group.items.map((item, index) => {
                      const { id, icon: Icon } = item;
                      const { shortLabel, hint } = sheetItemText(item, lang);
                      const isOpen = activeSheet != null && !!SHEET_KEYS_BY_TAB[id]?.includes(activeSheet);
                      return (
                      <button
                        key={id}
                        onClick={() => onTabChange(id)}
                        title={`${shortLabel} · ${hint}`}
                        aria-label={`${shortLabel}: ${hint}`}
                        aria-current={isOpen ? 'true' : undefined}
                        className={cn(
                          "group/lib flex w-full items-center rounded-[10px] text-left transition-colors",
                          NAV_TINT[id],
                          isPanel ? 'h-10 gap-2.5 px-2.5' : (big ? 'h-12 gap-2.5 px-3' : 'h-10 gap-2.5 px-3'),
                          isOpen
                            ? 'bg-primary/10 text-foreground'
                            : isPanel
                              ? "text-foreground/80 hover:bg-foreground/[0.04]"
                              : "text-foreground hover:bg-black/[0.03] dark:hover:bg-[hsl(var(--surface-soft-hover))]"
                        )}
                      >
                        <Icon size={big ? 24 : 20} strokeWidth={isOpen ? 2.2 : 1.85} className="flex-shrink-0" style={{ color: 'hsl(var(--nav-tint, currentColor))' }} />
                        <NavLabel active={isOpen} variant={index + 1} wrapperClassName="min-w-0" className={cn('font-normal text-inherit', big ? 'text-title3' : 'text-headline')}>
                          {shortLabel}
                        </NavLabel>
                      </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-0.5">
              <DoodleRule variant={2} className="mb-2 text-foreground/25" />
              {sheetGroups.flatMap((group) =>
                group.items.map((item) => {
                  const { id, icon: Icon } = item;
                  const { shortLabel, hint } = sheetItemText(item, lang);
                  const isOpen = activeSheet != null && !!SHEET_KEYS_BY_TAB[id]?.includes(activeSheet);
                  return (
                    <button
                      key={id}
                      onClick={() => onTabChange(id)}
                      title={`${shortLabel} · ${hint}`}
                      aria-label={`${shortLabel}: ${hint}`}
                      aria-current={isOpen ? 'true' : undefined}
                      className={cn(
                        "relative flex h-10 w-10 items-center justify-center self-center rounded-[10px] transition-colors",
                        NAV_TINT[id],
                        isOpen
                          ? "bg-primary/12 text-primary"
                          : "text-muted-foreground hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground"
                      )}
                    >
                      {isOpen && (
                        <span
                          aria-hidden
                          className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 -translate-x-1.5 rounded-full bg-primary"
                        />
                      )}
                      <Icon size={19} strokeWidth={isOpen ? 2.2 : 1.85} style={{ color: 'hsl(var(--nav-tint, currentColor))' }} />
                    </button>
                  );
                })
              )}
            </div>
          )}
        </nav>

        {expanded && nextDue && !isPanel && (
          <div className="mt-4 px-1.5">
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent('navigate-to-dues', { detail: { dueId: nextDue.id } }));
              }}
              className="w-full rounded-[14px] border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-[hsl(var(--surface-soft-hover))]"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-caption2 text-muted-foreground/70">
                  {t('plan.comingUp')}
                </span>
                <ChevronRight size={12} className="text-muted-foreground/40" />
              </div>
              <p className="text-caption font-semibold text-foreground truncate">
                {nextDue.title}
              </p>
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                {nextDueDateLabel && (
                  <span className="text-caption2 text-muted-foreground/70">{nextDueDateLabel}</span>
                )}
                {nextDueRemainingLabel && (
                  <span className="text-caption2 text-primary/80">{nextDueRemainingLabel}</span>
                )}
              </div>
              {nextDue.links?.[0] && (
                <p className="mt-1.5 truncate text-caption2 text-primary/70">
                  {nextDue.links[0].label || nextDue.links[0].url?.replace(/^https?:\/\//, '')}
                </p>
              )}
            </button>
          </div>
        )}

        <div
          className={cn(
            'relative',
            // Phone drawer: pack profile under nav (no stretched empty middle).
            // Desktop rail: pin profile to the bottom like before.
            isPanel ? 'mt-1.5 border-t border-border/35 px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5' : 'mt-auto pt-3.5',
            !isPanel && (expanded ? 'px-1.5' : 'px-2'),
          )}
        >
          <button
            onClick={() => onTabChange('profile')}
            title={displayName}
            className={cn(
              'flex items-center overflow-hidden rounded-[10px] transition-colors',
              isPanel ? 'h-10 w-full justify-start gap-2.5 px-2.5' : 'h-9',
              !isPanel && (expanded ? 'w-full justify-start gap-2 px-3' : 'w-9 justify-center self-center'),
              activeTab === 'profile'
                ? 'bg-black/[0.05] dark:bg-[hsl(var(--surface-soft))]'
                : 'hover:bg-black/[0.04] dark:hover:bg-[hsl(var(--surface-soft-hover))]'
            )}
          >
            {profile?.avatar_url ? (
              <StorageImage src={profile.avatar_url} alt="" className={cn(expanded || isPanel ? 'h-7 w-7' : 'h-9 w-9', 'rounded-full object-cover')} />
            ) : (
              <DoodleProfile size={20} className="text-[hsl(var(--text-soft))]" />
            )}
            {(expanded || isPanel) && (
              <span className="text-headline font-normal text-foreground">
                {displayName}
              </span>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
