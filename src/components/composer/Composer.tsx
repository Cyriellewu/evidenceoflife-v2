import {
  ClipboardEvent,
  KeyboardEvent,
  ReactNode,
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { InkWaveform } from '@/components/InkWaveform';
import { ArrowUp, Check, Loader2, ListChecks, Mic, X } from 'lucide-react';
import { dictationErrorKey, useDictation } from '@/hooks/useDictation';
import { joinSpoken } from '@/lib/dictationLang';
import { cn, isEnterSubmit } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { LINE_HEIGHT_PX, composerHeight, isTouchComposer } from './composerLayout';

/**
 * The one text composer used across the app (Recap, Plan, Deadlines, Habits,
 * Links, Notes).
 *
 * Slot rule (PM audit #27): the slots always sit in this order, with the same
 * size, radius, padding and placeholder style on every page:
 *
 *   [+ `leading`]  [text]  [mic `dictation`]  [`trailing`]  [send]
 *
 * A page hides a slot only when it means nothing there: no "+" where there is
 * nothing to attach (Habits, Notes), no mic where the browser has no speech
 * recognition (the hook hides it). `trailing` is for a page's own extra
 * action; the page composers leave it empty. Look: the glass pill on a phone,
 * the `ruled` line on desktop (pages pass `ruled={!isMobile}`; `SheetComposer`
 * does it for Upcoming).
 *
 * Idle and empty it is ONE slim row with 44px tap targets:
 *
 *   ┌──────────────────────────────────────────┐
 *   │ text (1 line)                    (mic) (↑)│
 *   └──────────────────────────────────────────┘
 *
 * Focusing it (or having text, attachments, `below` / `expand` rows, or an
 * active dictation) animates the box open to the two-row chat layout:
 *
 *   ┌──────────────────────────────────────────┐
 *   │ [attachments: photos · links · chips]     │
 *   │ text, growing up to maxRows, then scroll  │
 *   │ (+)  …leading            trailing (mic) (↑)│
 *   └──────────────────────────────────────────┘
 *   It collapses again on blur when the text is empty.
 *
 * `slim` opts out of the focus/text expansion for composers that never hold
 * attachments (the Plan task composer): it stays one row while typing and only
 * opens to the two-row layout when the text wraps past one line (the box then
 * grows, so a long title is never hidden) or when dictation is listening.
 *
 * Keys: with a mouse/keyboard, Enter sends and Shift+Enter adds a line. On a
 * touch screen Enter adds a line (phone keyboards have no Shift) and the send
 * button sends. IME confirmation never sends (isEnterSubmit).
 */
export interface ComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  /** Left side of the bottom row — usually the "+" menu. */
  leading?: ReactNode;
  /** Right side of the bottom row, after the mic and before send — a page's own extra action (e.g. the inline insert's camera / place / cancel). */
  trailing?: ReactNode;
  /** Shown inside the box above the text: photo thumbnails, link cards, chips. */
  attachments?: ReactNode;
  /** Shown outside, just above the box (e.g. suggestions). */
  above?: ReactNode;
  /** Inside the box, after the text and before the toolbar (edit cards put time/place/photos here). */
  below?: ReactNode;
  /** Shown inside the box below the bottom row (e.g. a date editor). */
  expand?: ReactNode;
  /** Soft blur fade just above the box, so content scrolls under it instead of hitting a hard edge. */
  fade?: boolean;
  /** Long-press (or right-click) on send, e.g. to open the options the "+" used to hold. */
  onSendLongPress?: () => void;
  /** Send is enabled when this is true (defaults to "has text"). */
  canSubmit?: boolean;
  loading?: boolean;
  disabled?: boolean;
  /** Hide the send button (host provides its own submit control). */
  hideSend?: boolean;
  sendLabel?: string;
  /** data-testid for the send button. */
  sendTestId?: string;
  /** Icon on the send button (default ↑). Editing uses ✓. */
  sendIcon?: ReactNode;
  /** Max visible lines before the text scrolls: phone / desktop. */
  maxRows?: { phone: number; desktop: number };
  autoFocus?: boolean;
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  /** Extra key handling (runs first; call preventDefault to stop the default). */
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  textareaRef?: Ref<HTMLTextAreaElement | null>;
  className?: string;
  /** data-testid for the textarea. */
  testId?: string;
  ariaLabel?: string;
  /**
   * Inline dictation: a mic in the bottom row; while listening the text row
   * shows a waveform and live words, with ✕ (discard) and ✓ (insert).
   * Hidden when the browser has no speech recognition.
   */
  dictation?: boolean;
  /** BCP-47 language for dictation, e.g. "zh-CN" or "en-US". */
  dictationLang?: string;
  /**
   * While dictating, offer "Sort it": hand the words to the smart sorter
   * (moments / tasks / deadlines) instead of inserting them. This replaces the
   * separate "Speak — sort it for me" entry, so there is one mic.
   */
  onSortDictation?: (text: string) => void;
  /** Stay a single slim row while focused/typing; expand only when the text wraps or dictation listens. */
  slim?: boolean;
  /**
   * Journal line instead of the glass pill: no box, a single ruled line under
   * the text and an ink arrow. For panes drawn on the dot-grid page.
   */
  ruled?: boolean;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  placeholder,
  leading,
  trailing,
  attachments,
  above,
  below,
  expand,
  canSubmit,
  loading,
  disabled,
  hideSend,
  sendLabel = 'Send',
  sendTestId,
  sendIcon,
  onSendLongPress,
  fade,
  maxRows = { phone: 4, desktop: 6 },
  autoFocus,
  onPaste,
  onKeyDown,
  onFocus,
  onBlur,
  textareaRef,
  className,
  testId,
  ruled,
  ariaLabel,
  dictation,
  dictationLang = 'zh-CN',
  onSortDictation,
  slim,
}: ComposerProps) {
  const dict = useDictation(dictationLang);
  const listening = dict.state !== 'idle';
  const insertDictation = () => {
    const spoken = dict.finish();
    if (spoken) onChange(joinSpoken(value, spoken));
    requestAnimationFrame(() => innerRef.current?.focus());
  };
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  useImperativeHandle(textareaRef, () => innerRef.current, []);
  const sendable = (canSubmit ?? value.trim().length > 0) && !loading && !disabled;

  // Slim only: latched once the text wraps, so the wider expanded field never flips it back mid-edit.
  const [wrapped, setWrapped] = useState(false);
  const resize = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const rows = isTouchComposer() || window.innerWidth < 640 ? maxRows.phone : maxRows.desktop;
    el.style.height = 'auto';
    const { height, scrolls } = composerHeight(el.scrollHeight, rows);
    el.style.height = `${height}px`;
    el.style.overflowY = scrolls ? 'auto' : 'hidden';
    if (slim && el.value) {
      const cs = window.getComputedStyle(el);
      const text = el.scrollHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
      if (text > LINE_HEIGHT_PX * 1.5) setWrapped(true);
    }
  }, [maxRows.desktop, maxRows.phone, slim]);

  useLayoutEffect(resize, [value, resize]);
  useEffect(() => { if (!value) setWrapped(false); }, [value]);
  useEffect(() => {
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [resize]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (!isEnterSubmit(e)) return;
    if (isTouchComposer()) return; // phone: Enter is a new line; the button sends
    e.preventDefault();
    if (sendable) onSubmit();
  };

  // Slim single row while idle and empty; the two-row layout otherwise.
  const [focused, setFocused] = useState(false);
  const expandedLayout = slim
    ? wrapped || !!attachments || !!below || !!expand || listening
    : focused || value.length > 0 || !!attachments || !!below || !!expand || listening || !!autoFocus;
  const flatRow = !expandedLayout;
  const boxRef = useRef<HTMLDivElement>(null);
  const lastHeight = useRef<number | null>(null);
  // Animate the box height when it opens or closes (content swaps instantly).
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const h = el.getBoundingClientRect().height;
    const prev = lastHeight.current;
    if (prev == null || Math.abs(prev - h) < 1) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.style.transition = 'none';
    el.style.height = `${prev}px`;
    void el.offsetHeight;
    el.style.transition = 'height 220ms cubic-bezier(0.32, 0.72, 0, 1)';
    el.style.height = `${h}px`;
    const done = window.setTimeout(() => { el.style.height = ''; el.style.transition = ''; }, 240);
    return () => { window.clearTimeout(done); el.style.height = ''; el.style.transition = ''; };
  }, [flatRow]);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (el && !el.style.height) lastHeight.current = el.getBoundingClientRect().height;
  });
  const tap = flatRow ? 'h-[44px] w-[44px]' : 'h-9 w-9';

  const trailingGroup = (
    <div
      data-testid="composer-trailing"
      className={cn('flex flex-shrink-0 items-center', flatRow ? 'gap-0 [&_button:not([data-send])]:h-[44px] [&_button:not([data-send])]:w-[44px]' : 'gap-1')}
    >
      {dictation && dict.supported && (
        <ComposerIconButton onClick={dict.start} ariaLabel="Dictate" testId="composer-dictate">
          <Mic size={17} />
        </ComposerIconButton>
      )}
      {trailing}
      {!hideSend && (
        <SendButton
          sendable={sendable}
          loading={loading}
          label={sendLabel}
          icon={sendIcon}
          onSubmit={onSubmit}
          onLongPress={onSendLongPress}
          testId={sendTestId}
          ruled={ruled}
          className={tap}
        />
      )}
    </div>
  );

  return (
    <div className={cn('w-full', className)}>
      {above}
      <div className="relative">
      {fade && !ruled && <div aria-hidden data-testid="composer-fade" className="composer-fade pointer-events-none absolute inset-x-[-0.5rem] bottom-full h-8" />}
      <div
        ref={boxRef}
        data-testid="composer-box"
        data-layout={flatRow ? 'slim' : 'expanded'}
        // Only the text field expands the box: focusing the "+" (or mic) in the slim row would swap the layout and remount the button mid-tap.
        onFocusCapture={(e) => { if ((e.target as Node) === innerRef.current) setFocused(true); }}
        onBlurCapture={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
        // Real frosted glass (.glass-capsule in index.css): thin tint so content shows blurred through it.
        className={ruled ? 'composer-ruled overflow-hidden' : 'glass-capsule overflow-hidden rounded-[24px]'}
        data-variant={ruled ? 'ruled' : undefined}
      >
        {attachments && <div className="px-3 pt-3">{attachments}</div>}
        {listening && (
          <DictationPanel finals={dict.finals} interim={dict.interim} pulse={dict.pulse} error={dict.error} />
        )}
        <div className={flatRow ? 'flex items-end pl-1 pr-0.5' : undefined}>
          {flatRow && leading && <div className="flex min-w-0 items-center" data-testid="composer-leading">{leading}</div>}
        <textarea
            ref={innerRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={onPaste}
            onFocus={onFocus}
            onBlur={onBlur}
            placeholder={placeholder}
            aria-label={ariaLabel ?? placeholder}
            data-testid={testId}
            disabled={disabled}
            autoFocus={autoFocus}
            rows={1}
          // Slim row: never wrap a long placeholder onto a second line. Its neighbours (the "+"
          // and the mic / send slots) already carry their own whitespace, so the text drops its
          // own side padding there; otherwise a 375px phone clipped the placeholder.
          wrap={flatRow && !(slim && value) ? 'off' : undefined}
            enterKeyHint={isTouchComposer() ? 'enter' : 'send'}
            className={cn('block min-w-0 flex-1 resize-none bg-transparent px-4 font-serif text-body leading-[22px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 sm:text-subhead', flatRow ? 'py-[11px]' : 'pt-3 w-full', flatRow && leading && 'pl-1', flatRow && !hideSend && 'pr-1', listening && '!hidden')}
            style={{ minHeight: LINE_HEIGHT_PX, overflowY: 'hidden' }}
          />
          {flatRow && trailingGroup}
        </div>
        {below && !listening && <div className="px-4 pt-2" data-testid="composer-below">{below}</div>}
        {!flatRow && <div className="flex items-center gap-1 px-2 pb-2 pt-1">
          {listening ? (
            <>
              {/* Listening language — its own choice, not the UI language. */}
              <button
                type="button"
                onClick={() => dict.setLang(dict.lang === 'zh-CN' ? 'en-US' : 'zh-CN')}
                aria-label={dict.lang === 'zh-CN' ? 'Listening for Chinese. Switch to English' : 'Listening for English. Switch to Chinese'}
                data-testid="dictation-lang"
                className="ml-1 inline-flex h-8 items-center rounded-full bg-[hsl(var(--surface-inset))] px-3 text-footnote font-medium text-foreground/80 transition-colors hover:text-foreground"
              >
                {dict.lang === 'zh-CN' ? '中文' : 'English'}
              </button>
              <div className="flex-1" />
              {onSortDictation && (
                <button
                  type="button"
                  onClick={() => { const spoken = dict.finish(); if (spoken) onSortDictation(spoken); }}
                  aria-label="Sort it for me"
                  data-testid="dictation-sort"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-footnote font-medium text-foreground/80 transition-colors hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground"
                >
                  <ListChecks size={14} />
                  {dict.lang === 'zh-CN' ? '帮我分类' : 'Sort it'}
                </button>
              )}
              <ComposerIconButton onClick={dict.cancel} ariaLabel="Discard dictation">
                <X size={18} />
              </ComposerIconButton>
              <button
                type="button"
                onClick={insertDictation}
                aria-label="Insert dictation"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90"
              >
                <Check size={18} strokeWidth={2.6} />
              </button>
            </>
          ) : (
          <>
          <div className="flex min-w-0 items-center gap-1">{leading}</div>
          <div className="flex-1" />
          {trailingGroup}
          </>
          )}
        </div>}
        {expand && <div className="border-t border-border/45 px-3 py-2">{expand}</div>}
      </div>
      </div>
    </div>
  );
}

/** Send button. A long press (or right-click) runs `onLongPress` instead of sending. */
function SendButton({
  sendable, loading, label, icon, onSubmit, onLongPress, className, ruled, testId,
}: {
  ruled?: boolean;
  testId?: string;
  sendable: boolean;
  loading?: boolean;
  label: string;
  icon?: ReactNode;
  onSubmit: () => void;
  onLongPress?: () => void;
  className?: string;
}) {
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  const clear = () => { window.clearTimeout(timer.current); };
  useEffect(() => clear, []);
  const handlers = onLongPress
    ? {
        onPointerDown: () => {
          fired.current = false;
          clear();
          timer.current = window.setTimeout(() => { fired.current = true; onLongPress(); }, 450);
        },
        onPointerUp: clear,
        onPointerLeave: clear,
        onPointerCancel: clear,
        onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); clear(); fired.current = true; onLongPress(); },
      }
    : {};
  return (
    // The wrapper takes the pointer events: a disabled button never receives them.
    <span className={cn('flex flex-shrink-0 items-center justify-center', className)} {...handlers}>
      <button
        type="button"
        data-send
        data-testid={testId}
        onClick={() => { if (fired.current) { fired.current = false; return; } if (sendable) onSubmit(); }}
        disabled={!sendable}
        aria-label={label}
        className="flex h-full w-full items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 disabled:pointer-events-none"
      >
        <span
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full transition-colors',
            ruled
              ? (sendable ? 'text-primary' : 'text-muted-foreground/60')
              : sendable
                ? 'bg-primary text-primary-foreground'
                : 'glass-capsule-strong text-foreground/70',
          )}
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : (icon ?? <ArrowUp size={17} strokeWidth={2.4} />)}
        </span>
      </button>
    </span>
  );
}

/** Round icon button for the composer's bottom row (plus, mic, camera, timer). */
export function ComposerIconButton({
  onClick,
  children,
  ariaLabel,
  title,
  active,
  className,
  testId,
}: {
  onClick?: () => void;
  children: ReactNode;
  ariaLabel: string;
  title?: string;
  active?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      data-testid={testId}
      className={cn(
        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full transition-colors',
        active
          ? 'bg-[hsl(var(--surface-inset))] text-foreground'
          : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** How long listening may stay silent before the panel says so (a busy or muted mic sends nothing, not an error). */
export const NO_SOUND_HINT_MS = 6000;

/** Live dictation: a hand-drawn ink waveform that lifts when speech arrives, and the words so far. */
function DictationPanel({ finals, interim, pulse, error }: { finals: string; interim: string; pulse: number; error: string | null }) {
  const { lang, t } = useLanguage();
  // The hook's pulse counts across sessions: compare with its value when this listening began.
  const pulseAtStart = useRef(pulse);
  const heard = pulse !== pulseAtStart.current || !!finals || !!interim;
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    setSilent(false);
    if (heard || error) return;
    const id = window.setTimeout(() => setSilent(true), NO_SOUND_HINT_MS);
    return () => window.clearTimeout(id);
  }, [heard, error]);
  return (
    <div className="px-4 pt-3" aria-live="polite" data-testid="dictation-panel">
      {!error && <InkWaveform pulse={pulse} />}
      <p className="mt-2 min-h-[22px] text-body leading-[22px] text-foreground sm:text-subhead">
        {error ? (
          <span role="alert" data-testid="dictation-error" className="text-muted-foreground">{t(dictationErrorKey(error))}</span>
        ) : finals || interim ? (
          <>
            {finals}
            {interim && <span className="text-muted-foreground"> {interim}</span>}
          </>
        ) : silent ? (
          <span data-testid="dictation-no-sound" className="text-muted-foreground">{t('dictation.noSound')}</span>
        ) : (
          <span className="text-muted-foreground">{lang === 'zh' ? '正在听…' : 'Listening…'}</span>
        )}
      </p>
    </div>
  );
}
