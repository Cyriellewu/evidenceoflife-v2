import { useState } from 'react';
import { Split } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Composer } from '@/components/composer/Composer';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { MAX_DAY_TEXT, buildDaySplitRequest, requestDaySplit, type DaySplitGroup, type DaySplitResult } from '@/lib/daySplit';
import type { BatchUi } from '@/lib/batchUi';
import { supabase } from '@/integrations/supabase/client';

/**
 * "About today": one free-text line about the whole day (typed or dictated),
 * split into a caption per moment on request. One call per press, never
 * automatic; the demo splits locally. Signed-in people see a line saying the
 * text goes to an AI service. The captions only fill the inputs below.
 *
 * The field is the app's own composer, so dictation looks and behaves as
 * everywhere else: a waveform and the live words while listening, ✕ / ✓, and
 * a plain-words line when the mic fails (it used to fail silently here).
 * `variant` a: a real split button under the field; b: the split is the
 * composer's send button.
 */
export function AboutTodaySplit({ groups, disabled, onSplit, variant = 'a' }: {
  groups: DaySplitGroup[];
  disabled?: boolean;
  onSplit: (result: DaySplitResult, text: string) => void;
  variant?: BatchUi;
}) {
  const { t, lang } = useLanguage();
  const { isDemo } = useAuth();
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

  return (
    <div data-testid="about-today" data-variant={variant} className="pb-3 pt-1">
      <Composer
        value={text}
        onChange={v => setText(v.slice(0, MAX_DAY_TEXT))}
        onSubmit={() => void split()}
        placeholder={t('batch.aboutPlaceholder')}
        ariaLabel={t('batch.about')}
        testId="about-today-text"
        disabled={disabled}
        dictation
        dictationLang={lang === 'zh' ? 'zh-CN' : 'en-US'}
        maxRows={{ phone: 6, desktop: 6 }}
        hideSend={variant === 'a'}
        canSubmit={canSplit}
        loading={busy}
        sendLabel={t('batch.split')}
        sendIcon={<Split size={16} strokeWidth={2.2} />}
        sendTestId={variant === 'b' ? 'about-today-split' : undefined}
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        {variant === 'a' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="about-today-split"
            onClick={() => void split()}
            disabled={!canSplit}
          >
            <Split className="text-primary" />
            {busy ? t('batch.splitting') : t('batch.split')}
          </Button>
        )}
        {note && <p data-testid="about-today-note" role="status" className="text-footnote text-muted-foreground">{note}</p>}
        {/* The demo splits on the device, so only signed-in people are told their text leaves it. */}
        {!isDemo && <p data-testid="about-today-ai-notice" className="text-footnote text-muted-foreground">{t('batch.splitAiNotice')}</p>}
      </div>
    </div>
  );
}
