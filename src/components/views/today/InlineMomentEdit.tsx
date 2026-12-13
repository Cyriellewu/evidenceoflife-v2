import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn, isEnterSubmit } from '@/lib/utils';
import { isTouchComposer } from '@/components/composer/composerLayout';

/**
 * Edit a moment's title or note right where it is shown, like typing in a
 * document. Same font, size and line height as the text it replaces so the
 * card does not jump. The parent decides how a value is saved.
 *
 * Keys: Escape cancels. Enter saves (Shift+Enter adds a line in a note); on a
 * touch screen Enter adds a line in a note because phone keyboards have no
 * Shift. Leaving the field (blur) saves when there is something to save.
 * IME confirmation never saves (isEnterSubmit).
 */
interface InlineMomentEditProps {
  variant: 'title' | 'note';
  initialValue: string;
  ariaLabel: string;
  placeholder?: string;
  /** Called once, before onClose, with the trimmed value when it is non-empty and changed. */
  onSave: (value: string) => void;
  /** Called once when editing ends (saved or not). `viaKeyboard` is true for Escape / Enter. */
  onClose: (viaKeyboard: boolean) => void;
}

const VARIANT_CLASS = {
  // Same type as the title span in the Recap card.
  title:
    '-mx-1 min-w-0 flex-1 rounded-sm bg-foreground/[0.04] px-1 font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] text-foreground sm:text-body sm:font-semibold',
  // Same type and left rule as NoteCard.
  note:
    'mt-1.5 block w-full border-l-2 border-primary/50 bg-transparent pl-3 font-serif text-subhead leading-relaxed text-foreground',
} as const;

export function InlineMomentEdit({
  variant, initialValue, ariaLabel, placeholder, onSave, onClose,
}: InlineMomentEditProps) {
  const [value, setValue] = useState(initialValue);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Enter/Escape unmounts the field, which can also blur it: finish only once.
  const doneRef = useRef(false);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  useLayoutEffect(resize, [value, resize]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const finish = (save: boolean, viaKeyboard: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const next = value.trim();
    if (save && next && next !== initialValue.trim()) onSave(next);
    onClose(viaKeyboard);
  };

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={ariaLabel}
      placeholder={placeholder}
      data-testid={variant === 'title' ? 'recap-title-input' : 'recap-note-input'}
      onChange={(e) => setValue(variant === 'title' ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false, true); return; }
        if (!isEnterSubmit(e)) return;
        if (variant === 'note' && isTouchComposer()) return; // phone: Enter is a new line; leaving the field saves
        e.preventDefault();
        finish(true, true);
      }}
      onBlur={() => finish(true, false)}
      className={cn('resize-none overflow-hidden focus:outline-none placeholder:text-muted-foreground/55', VARIANT_CLASS[variant])}
    />
  );
}
