import { ChangeEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, Download, LogOut, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn, isImeEnter } from '@/lib/utils';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useTheme, ThemeMode } from '@/hooks/useTheme';
import { useAccentColor } from '@/hooks/useAccentColor';
import { AccentPicker } from '@/components/profile/AccentPicker';
import { CircularTimeRing } from '@/components/CircularTimeRing';
import { GoogleCalendarButton } from '@/components/GoogleCalendarButton';
import { RouteRecordingToggle } from '@/components/RouteRecordingToggle';
import { PasswordSetting } from '@/components/PasswordSetting';
import { StorageImage } from '@/components/StorageImage';
import { SlidingSegmented } from '@/components/SlidingSegmented';
import { buildEvidenceExport, serializeEvidenceExport, evidenceExportFilename } from '@/lib/exportEvidence';
import { fmt12 } from '@/lib/clock12';
import { Moment } from '@/types';

/* iOS-style grouped list: a small heading above a rounded card of rows. */
function Group({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="px-4 pb-1.5 text-footnote text-muted-foreground">{title}</h2>}
      <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50 bg-card">
        {children}
      </div>
      {footer && <p className="px-4 pt-1.5 text-footnote leading-relaxed text-muted-foreground/75">{footer}</p>}
    </section>
  );
}

function Row({ label, children, className }: { label: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-[48px] items-center gap-3 px-4 py-2.5', className)}>
      <span className="flex-1 text-subhead text-foreground">{label}</span>
      {children}
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T;
  options: { id: T; label: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <SlidingSegmented<T>
      ariaLabel={ariaLabel}
      value={value}
      buttonClassName="inline-flex items-center gap-1 px-3 py-1.5 text-footnote font-medium"
      options={options.map(o => ({
        value: o.id,
        onSelect: () => onChange(o.id),
        label: <>{o.icon}{o.label}</>,
      }))}
    />
  );
}

export function SettingsPanel({ moments, onBack }: { moments: Moment[]; onBack: () => void }) {
  const { profile, updateProfile, uploadHomepageImage } = useProfile();
  const { lang, setLang } = useLanguage();
  const { user, isDemo, signOut } = useAuth();
  const { mode, setMode } = useTheme();
  const { saved: savedAccent, setAccent, options: accentOptions } = useAccentColor();
  const navigate = useNavigate();
  const zh = lang === 'zh';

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
    await updateProfile({ display_name: next || null });
    toast.success(zh ? '名字已更新' : 'Name updated');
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
      await updateProfile({ [field]: url });
      toast.success(zh ? '已更新' : 'Updated');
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
    void updateProfile({ wake_hour: r.wakeHour, wake_minute: r.wakeMinute, bedtime_hour: r.bedtimeHour, bedtime_minute: r.bedtimeMinute });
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

  const themeOptions: { id: ThemeMode; label: string; icon: ReactNode }[] = [
    { id: 'system', label: zh ? '自动' : 'Auto', icon: <Monitor size={13} /> },
    { id: 'light', label: zh ? '浅色' : 'Light', icon: <Sun size={13} /> },
    { id: 'dark', label: zh ? '深色' : 'Dark', icon: <Moon size={13} /> },
  ];

  return (
    <div className="flex-1 w-full overflow-y-auto bg-[hsl(var(--surface-soft))] px-4 pb-28 pt-2 sm:px-5">
      <div className="mx-auto max-w-[620px] space-y-6">
        <header className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={onBack}
            aria-label={zh ? '返回' : 'Back'}
            className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-secondary/50"
          >
            <ChevronLeft size={22} />
          </button>
          <h1 className="text-title1 text-foreground">{zh ? '设置' : 'Settings'}</h1>
        </header>

        <Group title={zh ? '个人资料' : 'Profile'}>
          <div className="flex items-center gap-3.5 px-4 py-3.5">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label={zh ? '更换头像' : 'Change photo'}
              className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-full bg-secondary"
            >
              {profile?.avatar_url ? (
                <StorageImage src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-[26px]">🌱</span>
              )}
              <span className="absolute inset-x-0 bottom-0 flex h-4 items-center justify-center bg-black/45">
                <Camera size={10} className="text-white" />
              </span>
              {uploadingAvatar && <span className="absolute inset-0 bg-black/40" />}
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
                className="w-full bg-transparent text-[17px] font-semibold text-foreground placeholder:text-muted-foreground/50 focus:outline-none"
              />
              {user?.email && !isDemo && <p className="truncate text-footnote text-muted-foreground">{user.email}</p>}
            </div>
          </div>
          <Row label={zh ? '封面图' : 'Cover image'}>
            <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={e => upload(e, 'homepage_image_url', setUploadingCover)} />
            {profile?.homepage_image_url && (
              <button
                type="button"
                onClick={() => updateProfile({ homepage_image_url: null })}
                aria-label={zh ? '恢复默认' : 'Reset'}
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60"
              >
                <RotateCcw size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              disabled={uploadingCover}
              className="text-subhead text-primary disabled:opacity-50"
            >
              {uploadingCover ? '…' : zh ? '更换' : 'Change'}
            </button>
          </Row>
        </Group>

        <Group title={zh ? '外观' : 'Appearance'}>
          <Row label={zh ? '主题' : 'Theme'}>
            <Segmented ariaLabel={zh ? '主题' : 'Theme'} value={mode} options={themeOptions} onChange={setMode} />
          </Row>
          <div className="px-4 py-3">
            <p className="mb-2.5 text-subhead text-foreground">{zh ? '强调色' : 'Accent color'}</p>
            <AccentPicker value={savedAccent} options={accentOptions} onChange={setAccent} zh={zh} />
          </div>
          <Row label={zh ? '语言' : 'Language'}>
            <Segmented
              ariaLabel={zh ? '语言' : 'Language'}
              value={zh ? 'zh' : 'en'}
              options={[{ id: 'zh', label: '中文' }, { id: 'en', label: 'English' }]}
              onChange={v => setLang(v)}
            />
          </Row>
        </Group>

        <Group
          title={zh ? '作息' : 'Sleep'}
          footer={zh ? '计划页的时间轴从起床画到睡觉。' : 'The Plan timeline runs from wake-up to bedtime.'}
        >
          <Row label={zh ? '起床' : 'Wake up'}>
            <span className="text-subhead tabular-nums text-muted-foreground">{fmt12(wakeHour, wakeMinute)}</span>
          </Row>
          <Row label={zh ? '睡觉' : 'Bedtime'}>
            <span className="text-subhead tabular-nums text-muted-foreground">{fmt12(bedtimeHour, bedtimeMinute)}</span>
          </Row>
          <div className="px-4 py-4">
            <CircularTimeRing
              wakeHour={wakeHour} wakeMinute={wakeMinute}
              bedtimeHour={bedtimeHour} bedtimeMinute={bedtimeMinute}
              lang={lang}
              onWakeChange={(h, m) => setRhythm({ wakeHour: h, wakeMinute: m })}
              onBedtimeChange={(h, m) => setRhythm({ bedtimeHour: h, bedtimeMinute: m })}
              onCommit={commitRhythm}
            />
          </div>
        </Group>

        <Group title={zh ? '连接' : 'Connections'}>
          <GoogleCalendarButton />
          <RouteRecordingToggle />
        </Group>

        <Group
          title={zh ? '账号与数据' : 'Account & data'}
          footer={zh ? '你的记录默认私密。导出是一份 JSON，随时可以带走。' : 'Your records are private. The export is one JSON file you can keep.'}
        >
          {!isDemo && user && <PasswordSetting lang={lang} email={user.email} variant="row" />}
          <button type="button" onClick={exportEvidence} className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-secondary/40">
            <Download size={17} className="text-muted-foreground" />
            <span className="flex-1 text-subhead text-foreground">{zh ? '导出全部记录' : 'Export all records'}</span>
          </button>
          {!isDemo && user && (
            <button type="button" onClick={() => void logOut()} className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2.5 text-left text-subhead text-destructive hover:bg-secondary/40">
              <LogOut size={17} />
              {zh ? '退出登录' : 'Log out'}
            </button>
          )}
        </Group>
      </div>
    </div>
  );
}
