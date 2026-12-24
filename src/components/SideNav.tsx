import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { DoodleProfile } from '@/components/DoodleIcons';
import { TabType } from '@/types';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import { useDues } from '@/hooks/useDues';
import { format } from 'date-fns';
import { NavRow, NAV_ICON_SIZE } from '@/components/NavRow';
import { DoodleWavyLine } from '@/components/DoodleCircle';
import { DoodleRule } from '@/components/DoodleDivider';
import { StorageImage } from '@/components/StorageImage';
import { NAV_TINT, SHEET_KEYS_BY_TAB, sheetGroups, sheetItemLabel, tabConfig, type SheetKey } from '@/components/navConfig';
import { formatClockTime, formatShortDate } from '@/lib/timeFormat';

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
        return `${formatShortDate(parsed, lang)} · ${formatClockTime(parsed)}`;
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
          : // Phone layout uses a side drawer (MobileNavChrome) — keep the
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
        // sidenav-rail: the public demo frame caps this to the space under its strip.
        isPanel ? 'py-0.5' : 'sidenav-rail sticky top-0 h-screen py-2.5',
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

        <nav
          aria-label="Navigation"
          className={cn(
            'flex min-h-0 flex-col gap-0.5 overflow-y-auto',
            isPanel ? 'mt-0.5 px-1.5 pb-1.5' : 'mt-3',
            !isPanel && (expanded ? 'px-1.5' : 'px-2'),
          )}
        >
          {/* Group 1: full-page views */}
          {orderedTabs.map(({ id, icon, labelKey }) => (
            <NavRow
              key={id}
              icon={icon}
              tint={NAV_TINT[id]}
              label={t(labelKey)}
              active={activeTab === id}
              collapsed={!expanded}
              aria-current={activeTab === id ? 'page' : undefined}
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
              className={cn(expanded && !isPanel && 'cursor-grab active:cursor-grabbing', draggedTab === id && 'opacity-60')}
            />
          ))}

          {/* One rule, then group 2: sheet openers, when there are any (Notes is now a sticky on Day). */}
          {sheetGroups.some((group) => group.items.length > 0) && (
            <DoodleRule variant={1} className={cn('my-2 text-foreground/25', !expanded && 'mx-auto w-6')} />
          )}
          {sheetGroups.flatMap((group) => group.items).map((item) => {
            const isOpen = activeSheet != null && !!SHEET_KEYS_BY_TAB[item.id]?.includes(activeSheet);
            return (
              <NavRow
                key={item.id}
                icon={item.icon}
                label={sheetItemLabel(item, lang)}
                active={isOpen}
                collapsed={!expanded}
                onClick={() => onTabChange(item.id)}
              />
            );
          })}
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
          data-testid="sidenav-footer"
          className={cn(
            'relative shrink-0',
            // The profile row owns its own footer: nothing floats over the nav rows.
            isPanel ? 'mt-1.5 border-t border-border/35 px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5' : 'mt-auto pt-3',
            !isPanel && (expanded ? 'px-1.5' : 'px-2'),
          )}
        >
          <NavRow
            label={displayName}
            active={activeTab === 'profile'}
            collapsed={!expanded && !isPanel}
            aria-label={displayName}
            onClick={() => onTabChange('profile')}
            leading={
              profile?.avatar_url ? (
                <StorageImage src={profile.avatar_url} alt="" className="h-[22px] w-[22px] flex-shrink-0 rounded-full object-cover" />
              ) : (
                <DoodleProfile size={NAV_ICON_SIZE} strokeWidth={1.85} className={cn('flex-shrink-0', NAV_TINT.profile)} />
              )
            }
          />
        </div>
      </div>
    </aside>
  );
}
