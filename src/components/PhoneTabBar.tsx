import { DoodleProfile, NavDoodleIcon, type DoodleIcon } from '@/components/DoodleIcons';
import { DoodleUnderline } from '@/components/DoodleCircle';
import { StorageImage } from '@/components/StorageImage';
import { sheetGroups, sheetItemLabel, tabConfig } from '@/components/navConfig';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import type { TabType } from '@/types';
import { cn } from '@/lib/utils';
import { DEFAULT_PHONE_NAV_LAYOUT, PHONE_NAV_ROW, type PhoneNavLayout } from '@/lib/phoneNav';

type NavItem = { id: TabType; icon: DoodleIcon; label: string };

/**
 * Phone navigation: one slim row of ink icons with handwritten words at the
 * bottom edge (Day · Calendar · Map · Notes · Me). Replaces the ☰ drawer, so
 * every place is one tap away and nothing hides behind a menu. Solid page
 * background with a hairline, no glass. Hidden while a text field has focus.
 */
export function PhoneTabBar({
  activeTab,
  onTabChange,
  layout = DEFAULT_PHONE_NAV_LAYOUT,
  hidden = false,
}: {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  layout?: PhoneNavLayout;
  /** Keyboard open: slide the row away so only the input shows. */
  hidden?: boolean;
}) {
  const { t, lang } = useLanguage();
  const { profile } = useProfile();
  const places: NavItem[] = [
    ...tabConfig.map(({ id, icon, labelKey }) => ({ id, icon, label: t(labelKey) })),
    ...sheetGroups.flatMap((g) => g.items).map((item) => ({ id: item.id, icon: item.icon, label: sheetItemLabel(item, lang) })),
  ];
  const me: NavItem = { id: 'profile', icon: DoodleProfile, label: t('nav.profile') };

  return (
    <nav
      data-testid="phone-tab-bar"
      data-layout={layout}
      aria-label={lang === 'zh' ? '导航' : 'Navigation'}
      aria-hidden={hidden || undefined}
      {...(hidden ? { inert: '' as unknown as boolean } : {})}
      className={cn(
        'fixed inset-x-0 bottom-0 z-[44] border-t border-border/40 bg-background pb-[env(safe-area-inset-bottom)] md:hidden',
        'transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none',
        hidden && 'pointer-events-none translate-y-full opacity-0',
      )}
    >
      <ul
        className={cn('mx-auto flex max-w-lg items-stretch px-2', layout === 'b' && 'gap-1 pr-3')}
        style={{ height: PHONE_NAV_ROW[layout] }}
      >
        {(layout === 'a' ? [...places, me] : places).map((item) => (
          <li key={item.id} className="flex min-w-0 flex-1">
            <TabButton item={item} active={activeTab === item.id} layout={layout} onClick={() => onTabChange(item.id)} />
          </li>
        ))}
        {layout === 'b' && (
          <li className="flex shrink-0 items-center pl-1">
            <button
              type="button"
              data-testid="phone-tab-profile"
              onClick={() => onTabChange('profile')}
              aria-label={me.label}
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                activeTab === 'profile' ? 'text-foreground ring-1 ring-foreground/60 ring-offset-2 ring-offset-background' : 'text-muted-foreground',
              )}
            >
              {profile?.avatar_url ? (
                <StorageImage src={profile.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" />
              ) : (
                <DoodleProfile size={22} strokeWidth={1.85} />
              )}
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}

function TabButton({ item, active, layout, onClick }: { item: NavItem; active: boolean; layout: PhoneNavLayout; onClick: () => void }) {
  return (
    <button
      type="button"
      data-testid={`phone-tab-${item.id}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-w-0 flex-1 items-center justify-center rounded-lg font-handwriting transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        layout === 'a' ? 'flex-col gap-0.5 pt-0.5' : 'gap-1.5',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <NavDoodleIcon icon={item.icon} active={active} size={layout === 'a' ? 21 : 19} strokeWidth={active ? 2.1 : 1.75} className="shrink-0" />
      <span className="relative whitespace-nowrap text-footnote leading-none">
        {item.label}
        {active && <DoodleUnderline variant={1} animate={false} strokeWidth={2.2} color="currentColor" className="-bottom-1.5" />}
      </span>
    </button>
  );
}
