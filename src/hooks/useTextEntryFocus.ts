import { useEffect, useState } from 'react';

/** True for elements that raise a phone keyboard when focused. */
export function isTextEntryElement(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    const nonText = ['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'image', 'color'];
    return !nonText.includes(el.type) && !el.readOnly && !el.disabled;
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * Whether a text field currently has focus (the on-screen keyboard is, or is
 * about to be, open). Used to hide chrome that would sit above the keyboard.
 */
export function useTextEntryFocus(enabled = true): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!enabled) { setTyping(false); return; }
    const sync = () => setTyping(isTextEntryElement(document.activeElement));
    sync();
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    return () => {
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', sync);
    };
  }, [enabled]);
  return typing;
}
