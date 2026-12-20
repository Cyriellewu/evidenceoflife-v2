import { useEffect, useState } from 'react';
import { CalendarDays, Loader2, Unlink } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useGoogleCalendar } from '@/hooks/useGoogleCalendar';
import { useLanguage } from '@/hooks/useLanguage';

const ROW = 'flex min-h-[48px] items-center gap-3 px-4 py-2.5';

/** Google Calendar as Settings rows: connect, or show-in-app / calendar / disconnect. */
export function GoogleCalendarButton() {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  // Calendar metadata refreshes OAuth credentials, so only load it once connected.
  const [loadCalendars, setLoadCalendars] = useState(false);
  const gcal = useGoogleCalendar({ loadCalendars });
  useEffect(() => { if (gcal.connected) setLoadCalendars(true); }, [gcal.connected]);

  if (gcal.loading) {
    return (
      <div className={ROW}>
        <span className="flex-1 text-subhead text-foreground">Google Calendar</span>
        <Loader2 size={16} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!gcal.connected) {
    return (
      <button
        type="button"
        onClick={gcal.connect}
        disabled={gcal.syncing}
        className={`${ROW} w-full text-left hover:bg-secondary/40 disabled:opacity-60`}
      >
        <CalendarDays size={17} className="flex-shrink-0 text-muted-foreground" />
        <span className="flex-1 text-subhead text-foreground">Google Calendar</span>
        {gcal.syncing
          ? <Loader2 size={16} className="animate-spin text-muted-foreground" />
          : <span className="text-subhead text-primary">{zh ? '连接' : 'Connect'}</span>}
      </button>
    );
  }

  return (
    <>
      <div className={ROW}>
        <CalendarDays size={17} className="flex-shrink-0 text-muted-foreground" />
        <span className="flex-1 text-subhead text-foreground">Google Calendar</span>
        {gcal.syncing || gcal.calendarsStatus === 'loading'
          ? <Loader2 size={16} className="animate-spin text-muted-foreground" />
          : gcal.calendarsStatus === 'reconnect'
            ? (
              <button type="button" onClick={gcal.connect} className="text-subhead text-primary">
                {zh ? '重新连接' : 'Reconnect'}
              </button>
            )
            : gcal.calendarsStatus === 'failed'
              ? (
                <button
                  type="button"
                  onClick={gcal.reloadCalendars}
                  className="text-subhead text-muted-foreground"
                  aria-label={zh ? '暂时没连上 Google，重试' : "Couldn't reach Google, retry"}
                >
                  {zh ? '暂时没连上 · ' : "Couldn't reach · "}<span className="text-primary">{zh ? '重试' : 'Retry'}</span>
                </button>
              )
              : <span className="text-subhead text-muted-foreground">{zh ? '已连接' : 'Connected'}</span>}
      </div>
      <label className={ROW}>
        <span className="flex-1 text-subhead text-foreground">{zh ? '在 App 里显示日程' : 'Show events in app'}</span>
        <Switch checked={gcal.showInApp} onCheckedChange={gcal.setShowInApp} aria-label={zh ? '在 App 里显示日程' : 'Show events in app'} />
      </label>
      {gcal.calendars.length > 0 && (
        <label className={ROW}>
          <span className="text-subhead text-foreground">{zh ? '日历' : 'Calendar'}</span>
          <select
            className="ml-auto min-w-0 max-w-[60%] truncate rounded-lg bg-transparent py-1 text-right text-subhead text-foreground focus:outline-none"
            value={gcal.selectedCalendarId || ''}
            onChange={e => gcal.setSelectedCalendarId(e.target.value)}
          >
            {gcal.calendars.map(cal => (
              <option key={cal.id} value={cal.id}>
                {cal.summary}{cal.primary ? (zh ? '（主日历）' : ' (primary)') : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={gcal.disconnect}
        className={`${ROW} w-full text-left text-destructive hover:bg-secondary/40`}
      >
        <Unlink size={16} className="flex-shrink-0" />
        <span className="flex-1 text-subhead">{zh ? '断开连接' : 'Disconnect'}</span>
      </button>
    </>
  );
}
