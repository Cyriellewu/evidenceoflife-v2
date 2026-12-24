import { useLayoutEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useDictation } from '@/hooks/useDictation';
import { useLanguage } from '@/hooks/useLanguage';
import { joinSpoken } from '@/lib/dictationLang';
import { MAX_DAY_TEXT, buildDaySplitRequest, requestDaySplit, type DaySplitGroup, type DaySplitResult } from '@/lib/daySplit';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';

const LINK = 'inline-flex min-h-11 items-center px-1 font-handwriting text-subhead underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-sm disabled:opacity-40 disabled:hover:no-underline';

/**
 * "About today": one free-text line about the whole day (typed or dictated),
 * split into a caption per moment on request. One call per press, never
 * automatic; the demo splits locally. Signed-in people see a line saying the
 * text goes to an AI service. The captions only fill the inputs below.
 */
export function AboutTodaySplit({ groups, disabled, onSplit }: {
  groups: DaySplitGroup[];
  disabled?: boolean;
  onSplit: (result: DaySplitResult, text: string) => void;
}) {
  const { t, lang } = useLanguage();
  const { isDemo } = useAuth();
  const dict = useDictation(lang === 'zh' ? 'zh-CN' : 'en-US');
  const listening = dict.state !== 'idle';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const shown = listening ? joinSpoken(text, `${dict.finals}${dict.interim}`) : text;
  // Grow with the text so nothing written is hidden behind a scroll.
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);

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

  const toggleMic = () => {
    if (listening) {
      const spoken = dict.finish();
      if (spoken) setText(prev => joinSpoken(prev, spoken).slice(0, MAX_DAY_TEXT));
    } else {
      dict.start();
    }
  };

  return (
    <div data-testid="about-today" className="pb-2 pt-1">
      <div className="flex items-start gap-1">
        <textarea
          data-testid="about-today-text"
          ref={boxRef}
          value={shown}
          readOnly={listening}
          disabled={disabled}
          onChange={e => setText(e.currentTarget.value.slice(0, MAX_DAY_TEXT))}
          placeholder={t('batch.aboutPlaceholder')}
          aria-label={t('batch.about')}
          rows={2}
          className="min-h-[3.25rem] w-full resize-none border-b border-border/60 bg-transparent py-1.5 font-handwriting text-base leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none"
        />
        {dict.supported && (
          <button
            type="button"
            data-testid="about-today-mic"
            onClick={toggleMic}
            disabled={disabled}
            aria-pressed={listening}
            aria-label={listening ? t('batch.micDone') : t('batch.mic')}
            className={cn('flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60', listening && 'text-primary')}
          >
            <Mic size={18} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <button
          type="button"
          data-testid="about-today-split"
          onClick={() => void split()}
          disabled={disabled || busy || listening || !text.trim()}
          className={cn(LINK, 'text-foreground/85 underline decoration-primary/60')}
        >
          {busy ? t('batch.splitting') : t('batch.split')}
        </button>
        {note && <p data-testid="about-today-note" role="status" className="text-footnote text-muted-foreground">{note}</p>}
      </div>
      {/* The demo splits on the device, so only signed-in people are told their text leaves it. */}
      {!isDemo && <p data-testid="about-today-ai-notice" className="text-footnote text-muted-foreground">{t('batch.splitAiNotice')}</p>}
    </div>
  );
}
