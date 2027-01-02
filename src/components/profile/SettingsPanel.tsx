import { ChangeEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BedDouble, Camera, Download, Gift, Image, Languages, Palette, RotateCcw, SunMoon, Sunrise } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn, isImeEnter } from '@/lib/utils';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useTheme, ThemeMode } from '@/hooks/useTheme';
import { useAccentColor } from '@/hooks/useAccentColor';
import { AccentPicker } from '@/components/profile/AccentPicker';
import { DayBar } from '@/components/profile/DayBar';
import { SaveCue, useSaveCue } from '@/components/profile/SaveCue';
import { ROW_CLASS, RowBody, RowChevron, RowValue, SettingsGroup, WRAP_ROW_CLASS } from '@/components/profile/settingsList';
import { PageHeader } from '@/components/ui/page-header';
import { GoogleCalendarButton } from '@/components/GoogleCalendarButton';
import { RouteRecordingToggle } from '@/components/RouteRecordingToggle';
import { WidgetKeyRow } from '@/components/WidgetKeyRow';
import { PasswordSetting } from '@/components/PasswordSetting';
import { StorageImage } from '@/components/StorageImage';
import { SlashedTabs } from '@/components/SlashedTabs';
import { Switch } from '@/components/ui/switch';
import { useHolidayDecorPref } from '@/components/HolidayDecor';
import { setHolidayDecorEnabled } from '@/lib/holidays';
import { buildEvidenceExport, serializeEvidenceExport, evidenceExportFilename } from '@/lib/exportEvidence';
import { formatClockHM } from '@/lib/timeFormat';
import { Moment } from '@/types';

// Theme and Language: the app's one tab style, slashed words (owner, 2026-12-30).
function Segmented<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <SlashedTabs<T>
      ariaLabel={ariaLabel}
      value={value}
      onChange={onChange}
      // 44px words; -my-0.5 lets them overlap the row's own padding so the row keeps its old height.
      // ml-auto: when the words drop under the label (WRAP_ROW_CLASS) they stay on the right.
      className="-my-0.5 ml-auto"
      buttonClassName="inline-flex min-h-[44px] items-center py-0"
      options={options.map(o => ({ value: o.id, label: o.label }))}
    />
  );
}

export function SettingsPanel({ moments, onBack }: { moments: Moment[]; onBack: () => void }) {
  const { profile, updateProfile, uploadHomepageImage } = useProfile();
  const { lang, setLang, t } = useLanguage();
  const { user, isDemo, signOut } = useAuth();
  const holidayDecor = useHolidayDecorPref();
  const { mode, setMode } = useTheme();
  const { saved: savedAccent, customHex, setAccent, previewAccent, options: accentOptions } = useAccentColor();
  // Settings apply as you change them; each group quietly confirms the write.
  const profileCue = useSaveCue();
  const dayCue = useSaveCue();
  const lookCue = useSaveCue();
  const navigate = useNavigate();
  const zh = lang === 'zh';
  const [accentOpen, setAccentOpen] = useState(false);
  // Settings opens at its top: the scroll position of Me (on this page's
  // scroller or a parent such as <main>) must not carry over.
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (let el: HTMLElement | null = rootRef.current; el; el = el.parentElement) {
      if (el.scrollTop) el.scrollTop = 0;
    }
  }, []);

  const [name, setName] = useState(profile?.display_name || '');
  const [wakeHour, setWakeHour] = useState(profile?.wake_hour ?? 8);
  const [wakeMinute, setWakeMinute] = useState(profile?.wake_minute ?? 0);
  const [bedtimeHour, setBedtimeHour] = useState(profile?.bedtime_hour ?? 23);
  const [bedtimeMinute, setBedtimeMinute] = useState(profile?.bedtime_minute ?? 30);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name || '');
    setRhythm({
      wakeHour: profile.wake_hour, wakeMinute: profile.wake_minute,
      bedtimeHour: profile.bedtime_hour, bedtimeMinute: profile.bedtime_minute,
    });
  }, [profile]);

  const saveName = async () => {
    const next = name.trim();
    if (next === (profile?.display_name || '')) return;
    profileCue.track(updateProfile({ display_name: next || null }));
  };

  const upload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'avatar_url' | 'homepage_image_url',
    setBusy: (v: boolean) => void,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    const url = await uploadHomepageImage(file);
    if (url) {
      const ok = await updateProfile({ [field]: url });
      if (ok) toast.success(zh ? '已更新' : 'Updated');
      else toast.error(zh ? '没保存上，请重试' : "Couldn't save, please try again");
    } else {
      toast.error(zh ? '上传失败，请重试' : 'Upload failed, please try again');
    }
    setBusy(false);
  };

  // The ring commits once per drag; read the latest values from a ref so the
  // save never sees a stale render.
  const rhythmRef = useRef({ wakeHour, wakeMinute, bedtimeHour, bedtimeMinute });
  const setRhythm = (patch: Partial<typeof rhythmRef.current>) => {
    rhythmRef.current = { ...rhythmRef.current, ...patch };
    setWakeHour(rhythmRef.current.wakeHour);
    setWakeMinute(rhythmRef.current.wakeMinute);
    setBedtimeHour(rhythmRef.current.bedtimeHour);
    setBedtimeMinute(rhythmRef.current.bedtimeMinute);
  };
  const commitRhythm = () => {
    const r = rhythmRef.current;
    dayCue.track(updateProfile({ wake_hour: r.wakeHour, wake_minute: r.wakeMinute, bedtime_hour: r.bedtimeHour, bedtime_minute: r.bedtimeMinute }));
  };

  const exportEvidence = () => {
    try {
      const now = new Date();
      const data = buildEvidenceExport(moments, now);
      const blob = new Blob([serializeEvidenceExport(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = evidenceExportFilename(now);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(zh ? `已导出 ${data.counts.moments} 条记录` : `Exported ${data.counts.moments} moments`);
    } catch {
      toast.error(zh ? '导出失败，请重试' : 'Export failed, please try again');
    }
  };

  const logOut = async () => {
    await signOut();
    const { clearPhotoUrlCache } = await import('@/lib/momentPhotos');
    clearPhotoUrlCache();
    navigate('/', { replace: true });
  };

  const themeOptions: { id: ThemeMode; label: string }[] = [
    { id: 'system', label: zh ? '自动' : 'Auto' },
    { id: 'light', label: zh ? '浅色' : 'Light' },
    { id: 'dark', label: zh ? '深色' : 'Dark' },
  ];
  const hasAccount = !isDemo && !!user;
  // Hover tint only where a real pointer hovers: on a phone a tap leaves :hover stuck.
  const tap = 'transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]';

  return (
    <div ref={rootRef} data-testid="settings-panel" className="flex-1 w-full overflow-y-auto pb-28">
      {/* No pointed "‹" (owner, 2026-12-21 and 2027-01): the way back is the quiet
          word "Me" above the title, on phone and desktop alike (a standalone iPhone
          PWA has no browser Back, and the edge swipe is hard to discover). 44px target;
          the swipe and the phone's Back still work (useBackToClose in ProfileView). */}
      <PageHeader
        className="mx-auto max-w-[640px] pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]"
        eyebrow={
          <button
            type="button"
            onClick={onBack}
            aria-label={zh ? '返回' : 'Back'}
            data-testid="settings-back"
            className="-my-3 -ml-1 inline-flex min-h-[44px] min-w-[44px] items-center rounded-md px-1 transition-colors [@media(hover:hover)]:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {zh ? '我' : 'Me'}
          </button>
        }
        title={zh ? '设置' : 'Settings'}
      />
      <div className="mx-auto max-w-[640px] space-y-7 px-4 sm:px-5">
        <SettingsGroup id="profile" title={zh ? '个人资料' : 'Profile'} status={<SaveCue state={profileCue.state} zh={zh} />}>
          <div className="flex items-center gap-3.5 px-4 py-3">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label={zh ? '更换头像' : 'Change photo'}
              className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-full bg-secondary"
            >
              {profile?.avatar_url ? (
                <StorageImage src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-title1">🌱</span>
              )}
              <span className="absolute inset-x-0 bottom-0 flex h-4 items-center justify-center bg-foreground/45">
                <Camera size={10} className="text-background" />
              </span>
              {uploadingAvatar && <span className="absolute inset-0 bg-foreground/40" />}
            </button>
            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={e => upload(e, 'avatar_url', setUploadingAvatar)} />
            <div className="min-w-0 flex-1">
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                onBlur={saveName}
                onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) (e.target as HTMLInputElement).blur(); }}
                placeholder={zh ? '你的名字' : 'Your name'}
                aria-label={zh ? '名字' : 'Name'}
                className="w-full bg-transparent font-serif text-headline text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
              />
              {user?.email && !isDemo && <p className="break-all text-footnote text-muted-foreground">{user.email}</p>}
            </div>
          </div>
          {/* The picture at the top of Day. Tap the row to pick one; ↺ goes back to the daily artwork. */}
          <div className="flex items-center">
            <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={e => upload(e, 'homepage_image_url', setUploadingCover)} />
            <button type="button" onClick={() => coverInputRef.current?.click()} disabled={uploadingCover} className={cn(ROW_CLASS, tap, 'flex-1 disabled:opacity-60')}>
              <RowBody icon={Image} hue="dusty" label={zh ? '首页图片' : 'Home image'}>
                <RowValue>
                  {uploadingCover ? '…' : profile?.homepage_image_url ? (zh ? '自选' : 'Your own') : (zh ? '每日画作' : 'Daily artwork')}
                </RowValue>
                <RowChevron />
              </RowBody>
            </button>
            {profile?.homepage_image_url && (
              <button
                type="button"
                onClick={() => profileCue.track(updateProfile({ homepage_image_url: null }))}
                aria-label={zh ? '恢复每日画作' : 'Back to daily artwork'}
                className="mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60"
              >
                <RotateCcw size={15} />
              </button>
            )}
          </div>
        </SettingsGroup>

        <SettingsGroup id="day" title={zh ? '你的一天' : 'Your day'} status={<SaveCue state={dayCue.state} zh={zh} />}>
          <div className={ROW_CLASS}>
            <RowBody icon={Sunrise} hue="cream" label={zh ? '起床' : 'Wake up'}>
              <span className="text-body tabular-nums text-muted-foreground">{formatClockHM(wakeHour, wakeMinute)}</span>
            </RowBody>
          </div>
          <div className={ROW_CLASS}>
            <RowBody icon={BedDouble} hue="lavender" label={zh ? '睡觉' : 'Bedtime'}>
              <span className="text-body tabular-nums text-muted-foreground">{formatClockHM(bedtimeHour, bedtimeMinute)}</span>
            </RowBody>
          </div>
          <DayBar
            zh={zh}
            wake={{ hour: wakeHour, minute: wakeMinute }}
            bedtime={{ hour: bedtimeHour, minute: bedtimeMinute }}
            onWakeChange={t => setRhythm({ wakeHour: t.hour, wakeMinute: t.minute })}
            onBedtimeChange={t => setRhythm({ bedtimeHour: t.hour, bedtimeMinute: t.minute })}
            onCommit={commitRhythm}
          />
        </SettingsGroup>

        <SettingsGroup id="look" title={zh ? '外观' : 'Look'} status={<SaveCue state={lookCue.state} zh={zh} />}>
          <div className={WRAP_ROW_CLASS}>
            <RowBody icon={SunMoon} hue="lavender" label={zh ? '主题' : 'Theme'}>
              <Segmented ariaLabel={zh ? '主题' : 'Theme'} value={mode} options={themeOptions} onChange={setMode} />
            </RowBody>
          </div>
          <div>
            <button
              type="button"
              onClick={() => setAccentOpen(o => !o)}
              aria-expanded={accentOpen}
              data-testid="settings-accent-row"
              className={cn(ROW_CLASS, tap)}
            >
              <RowBody icon={Palette} hue="peach" label={zh ? '强调色' : 'Accent color'}>
                <span aria-hidden="true" className="h-4 w-4 flex-shrink-0 rounded-full bg-primary" />
                <span className={cn('transition-transform', accentOpen && 'rotate-90')}><RowChevron /></span>
              </RowBody>
            </button>
            {accentOpen && (
              <div className="px-4 pb-4 pt-1">
                <AccentPicker
                  value={savedAccent}
                  options={accentOptions}
                  customHex={customHex}
                  onChange={c => lookCue.track(setAccent(c))}
                  onPreview={previewAccent}
                  zh={zh}
                />
              </div>
            )}
          </div>
          <div className={WRAP_ROW_CLASS}>
            <RowBody icon={Languages} hue="dusty" label={zh ? '语言' : 'Language'}>
              <Segmented
                ariaLabel={zh ? '语言' : 'Language'}
                value={zh ? 'zh' : 'en'}
                options={[{ id: 'zh', label: '中文' }, { id: 'en', label: 'English' }]}
                onChange={v => setLang(v)}
              />
            </RowBody>
          </div>
          <label className={ROW_CLASS}>
            <RowBody icon={Gift} hue="rose" label={zh ? '节日装饰' : 'Holiday decorations'}>
              <Switch
                data-testid="settings-holiday-decor"
                checked={holidayDecor}
                onCheckedChange={setHolidayDecorEnabled}
                aria-label={zh ? '节日装饰' : 'Holiday decorations'}
              />
            </RowBody>
          </label>
        </SettingsGroup>

        <SettingsGroup
          id="connections"
          title={zh ? '连接' : 'Connections'}
          footer={hasAccount ? (zh ? '位置只在 App 打开时记录，只存在这台设备上。' : 'Location is recorded only while the app is open and stays on this device.') : t('settings.routeRecordingDemo')}
        >
          <GoogleCalendarButton />
          <RouteRecordingToggle />
          <WidgetKeyRow />
        </SettingsGroup>

        <SettingsGroup id="data" title={zh ? '数据' : 'Data'}>
          <button type="button" onClick={exportEvidence} className={cn(ROW_CLASS, tap)}>
            <RowBody icon={Download} hue="sage" label={zh ? '导出全部记录' : 'Export all records'}>
              <RowValue>JSON</RowValue>
            </RowBody>
          </button>
        </SettingsGroup>

        {hasAccount && (
          <SettingsGroup id="account" title={zh ? '账号' : 'Account'}>
            <PasswordSetting lang={lang} email={user.email} variant="row" />
            <button type="button" onClick={() => void logOut()} className={cn(ROW_CLASS, tap, 'justify-center text-body text-destructive')}>
              {zh ? '退出登录' : 'Log out'}
            </button>
          </SettingsGroup>
        )}
      </div>
    </div>
  );
}
