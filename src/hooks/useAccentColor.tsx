import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { patchProfileSettings } from '@/lib/profileSettings';
import { foregroundHslFor, hexToHsl, hslToHex, normalizeHex } from '@/lib/accentColor';

/**
 * User-selectable brand/accent color.
 *
 * The whole app derives its accent from a handful of CSS variables
 * (--primary, --ring, --dot-recorded, --sidebar-primary, --sidebar-ring).
 * We override them with an inline style on <html>, which beats both the light
 * `:root` and the dark `.dark` / media-query rules — so one value works for
 * light and dark alike. Terracotta (the original) stays as the default option,
 * so existing users see no change unless they pick something else.
 */

export interface AccentOption {
  id: string;
  labelZh: string;
  labelEn: string;
  /** Raw HSL triplet, e.g. "234 42% 62%" (no hsl() wrapper). */
  hsl: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { id: 'terracotta', labelZh: '赤陶橘', labelEn: 'Terracotta', hsl: '18 45% 55%' },
  { id: 'indigo', labelZh: '靛蓝', labelEn: 'Indigo', hsl: '234 42% 62%' },
  { id: 'sage', labelZh: '鼠尾草绿', labelEn: 'Sage', hsl: '155 28% 48%' },
  { id: 'slate', labelZh: '石板蓝', labelEn: 'Slate blue', hsl: '212 38% 56%' },
  { id: 'plum', labelZh: '梅紫', labelEn: 'Plum', hsl: '285 30% 60%' },
  { id: 'rose', labelZh: '玫瑰', labelEn: 'Rose', hsl: '345 55% 62%' },
  { id: 'teal', labelZh: '青碧', labelEn: 'Teal', hsl: '182 40% 44%' },
  // Later additions: same muted, mid-lightness family so they sit well in dark mode.
  { id: 'ochre', labelZh: '赭黄', labelEn: 'Ochre', hsl: '38 50% 52%' },
  { id: 'olive', labelZh: '橄榄', labelEn: 'Olive', hsl: '78 24% 46%' },
  { id: 'ocean', labelZh: '海蓝', labelEn: 'Ocean', hsl: '200 45% 50%' },
  { id: 'lavender', labelZh: '薰衣草', labelEn: 'Lavender', hsl: '258 32% 64%' },
  { id: 'clay', labelZh: '陶土红', labelEn: 'Clay', hsl: '8 42% 54%' },
  { id: 'graphite', labelZh: '石墨', labelEn: 'Graphite', hsl: '220 9% 54%' },
];

const STORAGE_KEY = 'app-accent';
/** The last custom colour, kept even after switching back to a preset. */
const CUSTOM_STORAGE_KEY = 'app-accent-custom';
const DEFAULT_ID = 'terracotta';
export const CUSTOM_ID = 'custom';

/** A preset (`id`) or a user-picked colour (`id: 'custom'` + `hex`). */
export interface AccentChoice {
  id: string;
  hex?: string;
}

const ACCENT_VARS = ['--primary', '--ring', '--dot-recorded', '--sidebar-primary', '--sidebar-ring'] as const;
const FOREGROUND_VARS = ['--primary-foreground', '--sidebar-primary-foreground'] as const;

export function sameAccent(a: AccentChoice, b: AccentChoice): boolean {
  return a.id === b.id && (a.id !== CUSTOM_ID || a.hex?.toLowerCase() === b.hex?.toLowerCase());
}

/** Raw HSL triplet for a choice (falls back to the default accent). */
export function accentHslOf(choice: AccentChoice): string {
  if (choice.id === CUSTOM_ID && choice.hex) return hexToHsl(choice.hex);
  return ACCENT_OPTIONS.find(o => o.id === choice.id)?.hsl ?? DEFAULT_HSL;
}

function applyAccent(choice: AccentChoice) {
  const root = document.documentElement;
  const clear = () => [...ACCENT_VARS, ...FOREGROUND_VARS].forEach(v => root.style.removeProperty(v));
  if (choice.id === CUSTOM_ID && choice.hex) {
    const hsl = hexToHsl(choice.hex);
    // Contrast is judged on the colour the browser will actually paint (the
    // rounded HSL), not on the picked hex.
    const fg = foregroundHslFor(hslToHex(hsl));
    ACCENT_VARS.forEach(v => root.style.setProperty(v, hsl));
    FOREGROUND_VARS.forEach(v => root.style.setProperty(v, fg));
    return;
  }
  clear();
  // Terracotta is the CSS default: with no override the stylesheet's own
  // light/dark values take over for the original look.
  const opt = ACCENT_OPTIONS.find(o => o.id === choice.id);
  if (opt && opt.id !== DEFAULT_ID) ACCENT_VARS.forEach(v => root.style.setProperty(v, opt.hsl));
}

/** Parse the stored string form (`plum` or `custom:#hex`) into a choice. */
export function parseAccent(stored: string | null | undefined): AccentChoice | null {
  if (stored?.startsWith(`${CUSTOM_ID}:`)) {
    const hex = normalizeHex(stored.slice(CUSTOM_ID.length + 1));
    return hex ? { id: CUSTOM_ID, hex } : null;
  }
  return stored && ACCENT_OPTIONS.some(o => o.id === stored) ? { id: stored } : null;
}

function serializeAccent(choice: AccentChoice): string {
  return choice.id === CUSTOM_ID ? `${CUSTOM_ID}:${choice.hex}` : choice.id;
}

function readStored(): AccentChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored?.startsWith(`${CUSTOM_ID}:`)) {
      const hex = normalizeHex(stored.slice(CUSTOM_ID.length + 1));
      if (hex) return { id: CUSTOM_ID, hex };
    } else if (stored && ACCENT_OPTIONS.some(o => o.id === stored)) {
      return { id: stored };
    }
  } catch { /* ignore */ }
  return { id: DEFAULT_ID };
}

function readStoredCustom(): string | null {
  try {
    const hex = normalizeHex(localStorage.getItem(CUSTOM_STORAGE_KEY) ?? '');
    if (hex) return hex;
  } catch { /* ignore */ }
  const current = readStored();
  return current.id === CUSTOM_ID && current.hex ? current.hex : null;
}

/** Where the last pick ended up: the account, this device only (demo / signed out), or nowhere. */
export type AccentSaveResult = 'saved' | 'local' | 'failed';

interface AccentColorContextType {
  /** Saved or, while previewing, the previewed id. */
  accentId: string;
  /** Raw HSL triplet (no hsl() wrapper) of the active accent — use as
   *  `hsl(${accentHsl})` or `hsl(${accentHsl} / 0.38)` to compose colors that
   *  follow the user's chosen brand color live, without going through the
   *  global --primary CSS var. */
  accentHsl: string;
  /** The saved choice (ignores any live preview). */
  saved: AccentChoice;
  /** The remembered custom colour (survives picking a preset), or null. */
  customHex: string | null;
  /** Persists a choice; resolves once the account write settles. */
  setAccent: (choice: AccentChoice) => Promise<AccentSaveResult>;
  setAccentId: (id: string) => void;
  /** Live-previews a choice without saving it; null drops the preview. */
  previewAccent: (choice: AccentChoice | null) => void;
  options: AccentOption[];
}

const DEFAULT_HSL = ACCENT_OPTIONS.find(o => o.id === DEFAULT_ID)?.hsl ?? '18 45% 55%';

const AccentColorContext = createContext<AccentColorContextType>({
  accentId: DEFAULT_ID,
  accentHsl: DEFAULT_HSL,
  saved: { id: DEFAULT_ID },
  customHex: null,
  setAccent: async () => 'local',
  setAccentId: () => {},
  previewAccent: () => {},
  options: ACCENT_OPTIONS,
});

export function AccentColorProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<AccentChoice>(readStored);
  const [customHex, setCustomHex] = useState<string | null>(readStoredCustom);
  const [preview, setPreview] = useState<AccentChoice | null>(null);
  const active = preview ?? saved;
  const { user, isDemo } = useAuth();
  const { profile, refetch } = useProfile();

  // The account's accent wins over this device's cache; localStorage only
  // serves the first paint. Applied once per distinct account value so a
  // fresh local choice is not clobbered by an unrelated profile refetch.
  const accountAccent = (() => {
    const s = profile?.settings;
    return s && typeof s === 'object' && !Array.isArray(s) && typeof s.accent === 'string' ? s.accent : null;
  })();
  const accountCustom = (() => {
    const s = profile?.settings;
    return s && typeof s === 'object' && !Array.isArray(s) && typeof s.accentCustom === 'string'
      ? normalizeHex(s.accentCustom)
      : null;
  })();
  // The remembered custom colour follows the account too (another device's pick).
  useEffect(() => {
    if (!accountCustom || pickedThisSession.current) return;
    setCustomHex(accountCustom);
    try { localStorage.setItem(CUSTOM_STORAGE_KEY, accountCustom); } catch { /* ignore */ }
  }, [accountCustom]);
  const appliedAccount = useRef<string | null>(null);
  // A pick whose save is still in flight beats an account value that was
  // still loading. Cleared once every save settles, so a later pick on
  // another device can apply here again.
  const pickedThisSession = useRef(false);
  const pendingSaves = useRef(0);
  // A different account starts with clean bookkeeping: its accent is applied
  // afresh, and the previous account's choices do not shadow it. Declared
  // before the apply effect so it runs first on the same commit.
  const userId = user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  useEffect(() => {
    appliedAccount.current = null;
    pickedThisSession.current = false;
    pendingSaves.current = 0;
  }, [userId]);
  useEffect(() => {
    if (!accountAccent || appliedAccount.current === accountAccent) return;
    if (pickedThisSession.current) return;
    appliedAccount.current = accountAccent;
    const choice = parseAccent(accountAccent);
    if (!choice) return;
    setSaved(prev => (sameAccent(prev, choice) ? prev : choice));
    if (choice.id === CUSTOM_ID && choice.hex) {
      const hex = choice.hex;
      setCustomHex(prev => prev ?? hex);
    }
    try { localStorage.setItem(STORAGE_KEY, serializeAccent(choice)); } catch { /* ignore */ }
  }, [accountAccent, userId]);

  // Apply before paint to avoid a flash of the default color.
  useLayoutEffect(() => { applyAccent(active); }, [active]);

  const setAccent = useCallback(async (choice: AccentChoice): Promise<AccentSaveResult> => {
    const next: AccentChoice =
      choice.id === CUSTOM_ID
        ? { id: CUSTOM_ID, hex: normalizeHex(choice.hex ?? '') ?? undefined }
        : { id: choice.id };
    if (next.id === CUSTOM_ID ? !next.hex : !ACCENT_OPTIONS.some(o => o.id === next.id)) return 'failed';
    setSaved(next);
    const value = serializeAccent(next);
    pickedThisSession.current = true;
    appliedAccount.current = value;
    try { localStorage.setItem(STORAGE_KEY, value); } catch { /* ignore */ }
    const patch: Record<string, string> = { accent: value };
    if (next.id === CUSTOM_ID && next.hex) {
      // Remember the custom colour on its own, so it can be re-picked and
      // edited after switching to a preset (here and on other devices).
      setCustomHex(next.hex);
      patch.accentCustom = next.hex;
      try { localStorage.setItem(CUSTOM_STORAGE_KEY, next.hex); } catch { /* ignore */ }
    }
    // Persist on the account too (never in demo mode, which has no backend).
    if (!user || isDemo) return 'local';
    const savedFor = user.id;
    pendingSaves.current++;
    let result: AccentSaveResult;
    try {
      const { error } = await patchProfileSettings(user.id, patch);
      result = error ? 'failed' : 'saved';
    } catch {
      result = 'failed'; // the local cache still applies on this device
    }
    // Once the last save settles, account values may apply again. The local
    // value stays as `appliedAccount`, so the echo of this write is a no-op,
    // and a fresh read replaces any profile row fetched before the write.
    if (savedFor === userIdRef.current && --pendingSaves.current <= 0) {
      pendingSaves.current = 0;
      pickedThisSession.current = false;
      void refetch?.();
    }
    return result;
  }, [user, isDemo, refetch]);
  const setAccentId = useCallback((id: string) => { void setAccent({ id }); }, [setAccent]);
  const previewAccent = useCallback((choice: AccentChoice | null) => setPreview(choice), []);

  const value = useMemo(
    () => ({
      accentId: active.id,
      accentHsl: accentHslOf(active),
      saved,
      customHex,
      setAccent,
      setAccentId,
      previewAccent,
      options: ACCENT_OPTIONS,
    }),
    [active, saved, customHex, setAccent, setAccentId, previewAccent],
  );

  return <AccentColorContext.Provider value={value}>{children}</AccentColorContext.Provider>;
}

export const useAccentColor = () => useContext(AccentColorContext);
