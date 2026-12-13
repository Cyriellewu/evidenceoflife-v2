import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { TAG_CATEGORY_ICONS } from '@/lib/autoTag';

/**
 * Hand-drawn line icons for the emoji the APP itself chooses (mood, category,
 * deadline, timer, replay). Original shapes on a 24-unit grid: round caps and
 * joins, deliberately uneven paths, a faint pencil-shade fill, and
 * `currentColor` so they follow the surrounding text / tag colour. Sized in `em`
 * so they occupy the same box as the glyph they replace. Anything not mapped
 * (an emoji the user typed) falls back to the native glyph.
 */

interface Doodle {
  label: string;
  /** Faint pencil-shade areas (filled, no stroke). */
  shade?: string;
  /** Outline strokes. */
  d: string;
}

const FACE = 'M12 3.2c4.9-.1 8.9 3.8 8.8 8.7-.1 5-4 8.9-8.9 8.9-5 0-8.8-4-8.7-9 .1-4.8 3.9-8.5 8.8-8.6z';
const PHONE = 'M6.2 4.6 8.8 4l1.8 4.2-1.8 1.4c.9 1.9 2.4 3.4 4.4 4.4l1.5-1.8 4.1 1.8-.6 2.6c-.2.8-.9 1.4-1.7 1.4C10.7 17.2 5.4 11.9 4.8 6.3c0-.8.6-1.5 1.4-1.7z';

const DOODLES: Record<string, Doodle> = {
  // Moods
  '🥰': { label: 'Loved', shade: FACE, d: `${FACE} M8 10.6c.6-.9 1.8-.9 2.4 0 M13.6 10.6c.6-.9 1.8-.9 2.4 0 M8.6 14c1.8 2.2 5.2 2.2 7 0 M18.5 3.2c-.6-1.1-2.2-.8-2.2.5 0 .9 1.4 1.7 2.2 2.4.8-.7 2.2-1.5 2.2-2.4 0-1.3-1.6-1.6-2.2-.5z` },
  '😄': { label: 'Happy', shade: FACE, d: `${FACE} M8 10.2c.6-1 1.8-1 2.4 0 M13.6 10.2c.6-1 1.8-1 2.4 0 M7.6 13.4c1 3.6 7.8 3.6 8.8 0z` },
  '🙂': { label: 'Calm', shade: FACE, d: `${FACE} M9 9.8v1 M15 9.8v1 M8.6 14.2c2 1.8 4.8 1.8 6.8 0` },
  '😮‍💨': { label: 'Tired', shade: FACE, d: `${FACE} M7.8 10.4c.8.7 1.7.7 2.5 0 M13.7 10.4c.8.7 1.7.7 2.5 0 M9 15.4c1.2-.6 2.4-.5 3.2.1 M15.6 15.6c1.5-.2 2.7.2 3.6 1 M16.2 18.2c1.1 0 1.9.3 2.6.9` },
  '😢': { label: 'Sad', shade: FACE, d: `${FACE} M9 10v1 M15 10v1 M8.8 16.2c2-1.8 4.6-1.8 6.4 0 M16.4 12.6c-1 1.5-1 2.3 0 2.7 1-.4 1-1.2 0-2.7z` },
  // Category / tag icons
  '📚': { label: 'Study', shade: 'M4.5 20V7.6h4V20z M9.8 20V5h4v15z', d: 'M4.5 20V7.6h4V20z M4.5 10.5h4 M9.8 20V5h4v15z M9.8 8h4 M15.2 19.6l2.9-13.6 3.7.8-2.9 13.6z M3.5 20.7h17.5' },
  '💼': { label: 'Work', shade: 'M3.8 9.2c0-.8.6-1.4 1.4-1.4h13.6c.8 0 1.4.6 1.4 1.4v9.4c0 .8-.6 1.4-1.4 1.4H5.2c-.8 0-1.4-.6-1.4-1.4z', d: 'M3.8 9.2c0-.8.6-1.4 1.4-1.4h13.6c.8 0 1.4.6 1.4 1.4v9.4c0 .8-.6 1.4-1.4 1.4H5.2c-.8 0-1.4-.6-1.4-1.4z M9 7.8V6.4c0-.6.5-1.1 1.1-1.1h3.8c.6 0 1.1.5 1.1 1.1v1.4 M3.9 13.2c5.5 1.2 10.7 1.2 16.2 0 M11 12.4v2.2h2v-2.2' },
  '🗂': { label: 'Admin', shade: 'M3.6 18.4V6.8c0-.6.4-1 1-1h4.4l2 2.2h7.4c.6 0 1 .4 1 1v9.4c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1z', d: 'M3.6 18.4V6.8c0-.6.4-1 1-1h4.4l2 2.2h7.4c.6 0 1 .4 1 1v9.4c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1z M7 12.6h10 M7 15.4h6' },
  '🏠': { label: 'Life', shade: 'M5.6 10.4v8.8c0 .4.3.7.7.7h11.4c.4 0 .7-.3.7-.7v-8.8L12 4.6z', d: 'M3.4 11.8 12 4.2l8.6 7.6 M5.6 10.4v8.8c0 .4.3.7.7.7h11.4c.4 0 .7-.3.7-.7v-8.8 M10 19.9v-5.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v5.2' },
  '🏃': { label: 'Health', d: 'M15.2 4.2a1.9 1.9 0 1 1-.1 3.8 1.9 1.9 0 0 1 .1-3.8z M13.6 8.8 10.6 12l3.2 2.4-1.2 4.6 M10.6 12 7.6 11.4 M10.8 11.6l3.4-1.6 2.6 2.4 M13.8 14.4l3.4 1.6 1.6 3.4 M12.6 19l-2.6 1.4' },
  '🗓': { label: 'Event', shade: 'M4.3 10.4h15.4v8.4c0 .6-.5 1.1-1.1 1.1H5.3c-.6 0-1.1-.5-1.1-1.1z', d: 'M4.2 6.8c0-.6.5-1.1 1.1-1.1h13.4c.6 0 1.1.5 1.1 1.1v12c0 .6-.5 1.1-1.1 1.1H5.3c-.6 0-1.1-.5-1.1-1.1z M4.3 10.4h15.4 M8.2 3.8v3.4 M15.8 3.8v3.4 M8.4 13.8h.1 M12 13.8h.1 M15.6 13.8h.1 M8.4 16.8h.1 M12 16.8h.1' },
  '☎': { label: 'Social', shade: PHONE, d: `${PHONE} M15 4.6c2.2.4 3.8 2 4.2 4.2 M15.2 7.6c.9.2 1.5.8 1.7 1.7` },
  '💸': { label: 'Finance', shade: 'M4 8.8c0-.5.4-.9.9-.9h10.2c.5 0 .9.4.9.9v6.4c0 .5-.4.9-.9.9H4.9c-.5 0-.9-.4-.9-.9z', d: 'M4 8.8c0-.5.4-.9.9-.9h10.2c.5 0 .9.4.9.9v6.4c0 .5-.4.9-.9.9H4.9c-.5 0-.9-.4-.9-.9z M10 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z M17.6 9.4l3-1.4 M18 12h2.8 M17.6 14.6l3 1.4' },
  '✈': { label: 'Travel', shade: 'M20.6 3.8 3.6 10.2l6.4 2.6z', d: 'M20.6 3.8 3.6 10.2l6.4 2.6 2.6 6.6z M20.6 3.8 10 12.8' },
  '🛍': { label: 'Shopping', shade: 'M5.4 8.4h13.2l.9 11.1c0 .5-.4.9-.9.9H5.4c-.5 0-.9-.4-.9-.9z', d: 'M5.4 8.4h13.2l.9 11.1c0 .5-.4.9-.9.9H5.4c-.5 0-.9-.4-.9-.9z M9 10.6V7.4a3 3 0 0 1 6 0v3.2' },
  '🛒': { label: 'Shop', d: 'M3.2 4.6h2.6l2.2 10.2h9.4l1.8-7.4H6.6 M9.4 18.4h.1 M16.4 18.4h.1' },
  '🏋': { label: 'Gym', d: 'M7.4 12h9.2 M5.4 8.4v7.2 M7.6 9.6v4.8 M16.4 9.6v4.8 M18.6 8.4v7.2 M3.4 10.4v3.2 M20.6 10.4v3.2' },
  '🍳': { label: 'Dine', shade: 'M11 4.6a6.4 6.4 0 1 1-.1 12.8 6.4 6.4 0 0 1 .1-12.8z', d: 'M11 4.6a6.4 6.4 0 1 1-.1 12.8 6.4 6.4 0 0 1 .1-12.8z M16.6 15.8 21 19.6 M11 9.6a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8z' },
  '☕': { label: 'Coffee', shade: 'M5 9.4h11v5.2c0 2.6-2 4.6-4.6 4.6h-1.8C7 19.2 5 17.2 5 14.6z', d: 'M5 9.4h11v5.2c0 2.6-2 4.6-4.6 4.6h-1.8C7 19.2 5 17.2 5 14.6z M16 10.4h1.4c1.4 0 2.4 1 2.4 2.2s-1 2.2-2.4 2.2H15.8 M8.4 4.6c-.8 1 .8 1.8 0 2.8 M12 4.4c-.8 1 .8 1.8 0 2.8 M4 21h13' },
  '🚶': { label: 'Walk', d: 'M12.6 3.6a1.8 1.8 0 1 1-.1 3.6 1.8 1.8 0 0 1 .1-3.6z M12.2 8.2 11 14 M12 9.4 9 12 M12.2 9.4l2.8 2.6 M11 14l-2 6 M11 14l3.4 2.4.4 3.8' },
  '🧹': { label: 'Clean', shade: 'M9.4 11.4l4 3.4c-.6 2.2-1.6 4-3 5.8-3-.4-5.4-1.8-7-4 2.4-.8 4.4-2.6 6-5.2z', d: 'M18.8 3.6 11.4 12.6 M9.4 11.4l4 3.4c-.6 2.2-1.6 4-3 5.8-3-.4-5.4-1.8-7-4 2.4-.8 4.4-2.6 6-5.2z M7.6 15.4l1.6 2.6 M10.6 14.2l1.2 2.4' },
  '💻': { label: 'Code', shade: 'M5.4 6.4c0-.5.4-.9.9-.9h11.4c.5 0 .9.4.9.9v8.2H5.4z', d: 'M5.4 6.4c0-.5.4-.9.9-.9h11.4c.5 0 .9.4.9.9v8.2H5.4z M3 17.6c.2 1 .8 1.4 1.6 1.4h14.8c.8 0 1.4-.4 1.6-1.4z' },
  '🎨': { label: 'Art', shade: 'M12 3.8c-4.8 0-8.4 3.4-8.4 7.8 0 4.6 3.8 7.8 8 7.8 1.4 0 2-.8 2-1.6 0-1-.8-1.4-.8-2.4 0-1 .8-1.6 1.8-1.6h2c1.8 0 3.6-1 3.6-3.4 0-3.6-3.6-6.6-8.2-6.6z', d: 'M12 3.8c-4.8 0-8.4 3.4-8.4 7.8 0 4.6 3.8 7.8 8 7.8 1.4 0 2-.8 2-1.6 0-1-.8-1.4-.8-2.4 0-1 .8-1.6 1.8-1.6h2c1.8 0 3.6-1 3.6-3.4 0-3.6-3.6-6.6-8.2-6.6z M7.6 11.4h.1 M10 7.8h.1 M14.4 7.8h.1' },
  '📞': { label: 'Call', shade: PHONE, d: PHONE },
  '🔄': { label: 'Replace', d: 'M19.2 10.4A7.4 7.4 0 0 0 5.6 8.2 M5.2 4.4l.4 4.2 4.2-.6 M4.8 13.6a7.4 7.4 0 0 0 13.6 2.2 M18.8 19.6l-.4-4.2-4.2.6' },
  // Deadline icons
  '📝': { label: 'Writing', shade: 'M5.1 4.7c0-.5.4-.9.9-.9h9.4v3.6h3.6v12.4c0 .5-.4.9-.9.9H6c-.5 0-.9-.4-.9-.9z', d: 'M6 3.8h9.4l3.6 3.6v12.4c0 .5-.4.9-.9.9H6c-.5 0-.9-.4-.9-.9V4.7c0-.5.4-.9.9-.9z M15.2 3.9v3.8h3.7 M8.2 11.4h7.6 M8.2 14.4h7.6 M8.2 17.2h4.4' },
  '✉': { label: 'Email', shade: 'M3.8 6.6c0-.5.4-.9.9-.9h14.6c.5 0 .9.4.9.9v10.8c0 .5-.4.9-.9.9H4.7c-.5 0-.9-.4-.9-.9z', d: 'M3.8 6.6c0-.5.4-.9.9-.9h14.6c.5 0 .9.4.9.9v10.8c0 .5-.4.9-.9.9H4.7c-.5 0-.9-.4-.9-.9z M4 7.2l8 6.2 8-6.2' },
  '🎤': { label: 'Interview', d: 'M12 3.6a3 3 0 0 1 3 3v4.8a3 3 0 0 1-6 0V6.6a3 3 0 0 1 3-3z M6.4 11.2c0 3.2 2.4 5.6 5.6 5.6s5.6-2.4 5.6-5.6 M12 16.8v3.6 M8.8 20.6h6.4' },
  '🩺': { label: 'Health appointment', d: 'M6 4.4v5.2c0 2.6 1.8 4.4 4 4.4s4-1.8 4-4.4V4.4 M5 4.2h2 M13 4.2h2 M10 14c0 3.2 1.6 5.4 4.6 5.4 2.6 0 4-1.8 4-4 M18.6 11.6a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z' },
  '🎁': { label: 'Gift', shade: 'M4.6 11.4h14.8v8.2c0 .5-.4.9-.9.9H5.5c-.5 0-.9-.4-.9-.9z', d: 'M4.6 11.4h14.8v8.2c0 .5-.4.9-.9.9H5.5c-.5 0-.9-.4-.9-.9z M3.8 8c0-.4.3-.7.7-.7h15c.4 0 .7.3.7.7v3.4H3.8z M12 7.3v13.2 M12 7.3C10 3.6 6.6 4.4 7.6 6.4c.6 1 2.6 1 4.4.9 M12 7.3c2-3.7 5.4-2.9 4.4-.9-.6 1-2.6 1-4.4.9' },
  '📌': { label: 'Pinned', shade: 'M12 3.6c-2.6 0-4.6 2-4.6 4.4 0 3.2 4.6 8.6 4.6 8.6s4.6-5.4 4.6-8.6c0-2.4-2-4.4-4.6-4.4z', d: 'M12 3.6c-2.6 0-4.6 2-4.6 4.4 0 3.2 4.6 8.6 4.6 8.6s4.6-5.4 4.6-8.6c0-2.4-2-4.4-4.6-4.4z M12 6.4a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z M8 20.4h8' },
  // Recap chrome
  '⏱': { label: 'Timer', shade: 'M12 7.6a6.6 6.6 0 1 1-.1 13.2 6.6 6.6 0 0 1 .1-13.2z', d: 'M12 7.6a6.6 6.6 0 1 1-.1 13.2 6.6 6.6 0 0 1 .1-13.2z M10 3.8h4 M12 3.8v3.8 M12 11v4l2.4 1.4 M18 8l1.4-1.4' },
  '✨': { label: 'Sparkle', shade: 'M10.4 5c.8 4 1.8 5.2 6 6-4.2.8-5.2 2-6 6-.8-4-1.8-5.2-6-6 4.2-.8 5.2-2 6-6z', d: 'M10.4 5c.8 4 1.8 5.2 6 6-4.2.8-5.2 2-6 6-.8-4-1.8-5.2-6-6 4.2-.8 5.2-2 6-6z M18.2 3.6c.3 1.5.6 1.9 2.2 2.2-1.6.3-1.9.7-2.2 2.2-.3-1.5-.6-1.9-2.2-2.2 1.6-.3 1.9-.7 2.2-2.2z M18 15.6c.3 1.3.5 1.6 1.9 1.9-1.4.3-1.6.6-1.9 1.9-.3-1.3-.5-1.6-1.9-1.9 1.4-.3 1.6-.6 1.9-1.9z' },
};

/** Variation selectors differ between sources (✈ vs ✈️); the map ignores them. */
const norm = (s: string) => s.replace(/️/g, '').trim();

/** Tag words (as typed / auto-tagged) that map to a doodle without an emoji. */
const TAG_ALIASES: Record<string, string> = {
  study: '📚', work: '💼', admin: '🗂', life: '🏠', health: '🏃', event: '🗓', social: '☎', finance: '💸', travel: '✈',
  shopping: '🛍', dine: '🍳', food: '🍳', gym: '🏋', exercise: '🏃', coffee: '☕', walk: '🚶', clean: '🧹', shop: '🛒',
  code: '💻', art: '🎨', call: '📞', replace: '🔄',
};

export function hasDoodleEmoji(emoji: string | null | undefined): boolean {
  return !!emoji && norm(emoji) in DOODLES;
}

interface DoodleEmojiProps {
  emoji: string;
  className?: string;
  style?: CSSProperties;
  /** Override the accessible name (defaults to the emoji's meaning). */
  label?: string;
}

/** Hand-drawn icon for an app-owned emoji; native glyph for anything else. */
export function DoodleEmoji({ emoji, className, style, label }: DoodleEmojiProps) {
  const doodle = DOODLES[norm(emoji)];
  if (!doodle) {
    return <span data-testid="native-emoji" className={className} style={style}>{emoji}</span>;
  }
  return (
    <svg
      data-testid="doodle-emoji"
      role="img"
      aria-label={label ?? doodle.label}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('inline-block h-[1.1em] w-[1.1em] shrink-0 align-[-0.15em]', className)}
      style={style}
    >
      {doodle.shade && <path d={doodle.shade} fill="currentColor" fillOpacity={0.16} stroke="none" />}
      <path d={doodle.d} />
    </svg>
  );
}

/** Doodle for a category / tag word ("study", "dine"), or null when unknown. */
export function DoodleTagIcon({ tag, className, style }: { tag: string; className?: string; style?: CSSProperties }) {
  const key = tag.trim().toLowerCase();
  const emoji = TAG_ALIASES[key] ?? TAG_CATEGORY_ICONS[key];
  return emoji ? <DoodleEmoji emoji={emoji} className={className} style={style} /> : null;
}

const LEADING_EMOJI = /^((?:\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*))\s*(.*)$/su;

/** A tag chip label: "🍳 Dine" renders the doodle plus "Dine"; "study" gets its category doodle. */
export function DoodleTagLabel({ tag, className }: { tag: string; className?: string }) {
  const m = tag.match(LEADING_EMOJI);
  if (m && m[2]) {
    return <><DoodleEmoji emoji={m[1]} className={className} />{m[2]}</>;
  }
  const icon = TAG_CATEGORY_ICONS[tag.toLowerCase()] ?? TAG_ALIASES[tag.toLowerCase()];
  return <>{icon && <DoodleEmoji emoji={icon} className={className} />}{tag}</>;
}

export const DOODLE_EMOJI_KEYS = Object.keys(DOODLES);
