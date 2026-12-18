import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { isRouteRecordingEnabled, setRouteRecordingEnabled } from '@/lib/routeRecorder';

/**
 * Settings row: record the day route while the app is open. Same storage key
 * as before (`eol:route-recording:v1:<user>`); Index.tsx starts the recorder
 * when the change event fires. The demo never records a real track.
 */
export function RouteRecordingToggle() {
  const { t } = useLanguage();
  const { user, isDemo } = useAuth();
  const owner = isDemo ? undefined : user?.id;
  const [recording, setRecording] = useState(() => isRouteRecordingEnabled(owner));

  const toggle = (on: boolean) => {
    if (!owner) return;
    if (on && navigator.geolocation) {
      // Ask now, from the tap, so the permission prompt has context.
      navigator.geolocation.getCurrentPosition(() => {}, () => {}, { timeout: 15_000 });
    }
    setRouteRecordingEnabled(owner, on);
    setRecording(on);
  };

  return (
    <label className={`flex min-h-[48px] items-center justify-between gap-4 px-4 py-2.5 ${owner ? '' : 'opacity-60'}`}>
      <span className="min-w-0">
        <span className="block text-subhead text-foreground">{t('settings.routeRecording')}</span>
        <span className="mt-0.5 block text-footnote leading-snug text-muted-foreground">
          {owner ? t('settings.routeRecordingHelp') : t('settings.routeRecordingDemo')}
        </span>
      </span>
      <Switch checked={recording && !!owner} onCheckedChange={toggle} disabled={!owner} />
    </label>
  );
}
