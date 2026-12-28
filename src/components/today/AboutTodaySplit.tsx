import { useState } from 'react';
import { Split } from 'lucide-react';
import { Composer } from '@/components/composer/Composer';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { MAX_DAY_TEXT, buildDaySplitRequest, requestDaySplit, type DaySplitGroup, type DaySplitResult } from '@/lib/daySplit';
import { supabase } from '@/integrations/supabase/client';

/**
 * "About today": one free-text line about the whole day (typed or dictated),
 * split into a caption per moment on request. At rest it is one small text
 * action ("写一句今天…"); the field opens only when tapped. One call per press,
 * never automatic; the demo splits locally. Signed-in people see a line saying
 * the text goes to an AI service. The captions only fill the moments below.
 *
 * The field is the app's own composer, so dictation looks and behaves as
 * everywhere else (waveform, live words, ✕ / ✓, a plain-words line when the
 * mic fails). The split is the composer's own send button: one field, one action.
 */
export function AboutTodaySplit({ groups, disabled, onSplit }: {
  groups: DaySplitGroup[];
  disabled?: boolean;
  onSplit: (result: DaySplitResult, text: string) => void;
}) {
  const { t, lang } = useLanguage();
  const { isDemo } = useAuth();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const canSplit = !disabled && !busy && !!text.trim() && groups.length > 0;

  const split = async () => {
    const said = text.trim();
    if (!said || busy || groups.length === 0) return;
    setBusy(true);
    setNote(null);
    try {
      const req = buildDaySplitRequest(said, lang === 'zh' ? 'zh' : 'en', groups);
      const res = await requestDaySplit(req, {
        isDemo,
        invoke: body => supabase.functions.invoke('day-split', { body }),
      });
      if (res.fallback) setNote(t('batch.splitFallback'));
      onSplit({ captions: res.captions, places: res.places }, said);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        data-testid="about-today-open"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="-mx-1 inline-flex min-h-9 items-center rounded-sm px-1 text-subhead text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-40"
      >
        {t('batch.aboutOpen')}
      </button>
    );
  }

  return (
    <div data-testid="about-today" className="pt-1">
      <Composer
        value={text}
        onChange={v => setText(v.slice(0, MAX_DAY_TEXT))}
        onSubmit={() => void split()}
        placeholder={t('batch.aboutPlaceholder')}
        ariaLabel={t('batch.about')}
        testId="about-today-text"
        disabled={disabled}
        autoFocus
        dictation
        dictationLang={lang === 'zh' ? 'zh-CN' : 'en-US'}
        maxRows={{ phone: 6, desktop: 6 }}
        canSubmit={canSplit}
        loading={busy}
        sendLabel={t('batch.split')}
        sendIcon={<Split size={16} strokeWidth={2.2} />}
        sendTestId="about-today-split"
      />
      {(note || !isDemo) && (
        <div className="mt-1.5 space-y-0.5 px-1">
          {note && <p data-testid="about-today-note" role="status" className="text-footnote text-muted-foreground">{note}</p>}
          {/* The demo splits on the device, so only signed-in people are told their text leaves it. */}
          {!isDemo && <p data-testid="about-today-ai-notice" className="text-footnote text-muted-foreground">{t('batch.splitAiNotice')}</p>}
        </div>
      )}
    </div>
  );
}
