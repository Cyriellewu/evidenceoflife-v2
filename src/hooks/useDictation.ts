import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanFillerWords } from '@/lib/fillerWords';
import { joinSpoken, readDictationLang, saveDictationLang, type DictationLang } from '@/lib/dictationLang';

/**
 * Inline dictation for the composer — the browser's free Web Speech API.
 * Start → live text (final + interim) → finish() returns the cleaned text,
 * cancel() drops it. No audio leaves the browser through our code.
 */

interface ResultLike { isFinal: boolean; 0: { transcript: string } }
interface EventLike { resultIndex: number; results: ArrayLike<ResultLike> }
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventLike) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type Ctor = new () => RecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isDictationSupported(): boolean {
  return getCtor() !== null;
}

/** Split a recognition event into the finals it adds and the current interim. */
export function readResults(e: EventLike): { finals: string; interim: string } {
  let finals = '';
  let interim = '';
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    if (r.isFinal) finals += r[0].transcript;
    else interim += r[0].transcript;
  }
  return { finals, interim };
}

/** Text to insert: joined, fillers removed, spacing normalised. */
export function dictationText(finals: string, interim: string): string {
  // Collapse whitespace, then drop any space that sits next to a Chinese
  // character (engines and our own joining used to leave "我 今天 去了").
  const text = joinSpoken(finals, interim)
    .replace(/\s+/g, ' ')
    // (no lookbehind: older iOS Safari can't parse it)
    .replace(/([\u3000-\u303f\u3400-\u9fff\uff00-\uffef]) /g, '$1')
    .replace(/ (?=[\u3000-\u303f\u3400-\u9fff\uff00-\uffef])/g, '')
    .trim();
  return cleanFillerWords(text);
}

export type DictationState = 'idle' | 'listening' | 'error';

/**
 * The i18n key that says, in plain words, why dictation stopped. Every error
 * the engine reports gets a line: a silent failure looks exactly like a mic
 * that was never tapped. Codes from the Web Speech API (`SpeechRecognitionErrorEvent.error`).
 */
export function dictationErrorKey(error: string): string {
  switch (error) {
    case 'not-allowed': return 'dictation.errPermission';
    // iOS gives this when Siri / dictation is off, and often in a home-screen web app.
    case 'service-not-allowed': return 'dictation.errService';
    // Another app holds the mic (a phone or video call), or there is no mic.
    case 'audio-capture': return 'dictation.errBusy';
    case 'network': return 'dictation.errNetwork';
    case 'language-not-supported': return 'dictation.errLanguage';
    default: return 'dictation.errOther';
  }
}

export function useDictation(hintLang: string) {
  const [lang, setLangState] = useState<DictationLang>(() => readDictationLang(hintLang));
  const langRef = useRef(lang);
  const [state, setState] = useState<DictationState>('idle');
  const [finals, setFinals] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Bumps on every result, so the waveform can react to speech. */
  const [pulse, setPulse] = useState(0);
  const recRef = useRef<RecognitionLike | null>(null);
  const interimRef = useRef('');
  useEffect(() => { interimRef.current = interim; }, [interim]);
  const keepRef = useRef(false);

  /**
   * Release the current recognizer for good. Always abort() (not stop()): stop()
   * keeps the mic/service busy while it finalises, and on iOS Safari a new
   * instance started before the old one fully ends fails with "aborted" or
   * "not-allowed", which looked like "recognises once, then never again".
   * Handlers are detached first so a late onend/onerror from the old instance
   * can never touch the next session.
   */
  const stopRec = useCallback(() => {
    keepRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onspeechstart = null;
    rec.onend = null;
    rec.onerror = null;
    try { rec.abort(); } catch { /* already stopped */ }
  }, []);

  /** Create a FRESH recognizer and start it (Safari cannot restart an ended one). */
  const spawn = useCallback((): boolean => {
    const C = getCtor();
    if (!C) return false;
    const rec = new C();
    rec.lang = langRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    const live = () => recRef.current === rec;
    rec.onresult = (e) => {
      if (!live()) return;
      const { finals: f, interim: i } = readResults(e);
      if (f) setFinals((prev) => joinSpoken(prev, f));
      setInterim(i);
      setPulse((n) => n + 1);
    };
    rec.onspeechstart = () => { if (live()) setPulse((n) => n + 1); };
    rec.onerror = (e) => {
      if (!live()) return;
      if (e?.error === 'no-speech' || e?.error === 'aborted') return; // onend follows and restarts
      keepRef.current = false;
      recRef.current = null;
      setError(e?.error ?? 'error');
      setState('error');
    };
    // Engines end after a pause even when continuous; keep listening with a
    // new instance until the person taps check or cross.
    rec.onend = () => {
      if (!live() || !keepRef.current) return;
      recRef.current = null;
      if (!spawn()) { keepRef.current = false; setState('idle'); }
    };
    recRef.current = rec;
    try {
      rec.start();
      return true;
    } catch {
      recRef.current = null;
      keepRef.current = false;
      setState('error');
      setError('start-failed');
      return true;
    }
  }, []);

  const start = useCallback((keepText = false) => {
    if (!getCtor()) return;
    stopRec();
    keepRef.current = true;
    if (!keepText) setFinals('');
    setInterim('');
    setError(null);
    setState('listening');
    spawn();
  }, [stopRec, spawn]);

  /** Switch the listening language (remembered); keeps what was heard so far. */
  const setLang = useCallback((next: DictationLang) => {
    langRef.current = next;
    setLangState(next);
    saveDictationLang(next);
    if (recRef.current) {
      setFinals((prev) => joinSpoken(prev, interimRef.current));
      start(true);
    }
  }, [start]);

  /** Stop and return the cleaned text. */
  const finish = useCallback((): string => {
    const text = dictationText(finals, interim);
    stopRec();
    setState('idle');
    setFinals('');
    setInterim('');
    return text;
  }, [finals, interim, stopRec]);

  const cancel = useCallback(() => {
    stopRec();
    setState('idle');
    setFinals('');
    setInterim('');
  }, [stopRec]);

  useEffect(() => () => stopRec(), [stopRec]);

  return {
    state, finals, interim, error, pulse, lang, setLang,
    start: () => start(false), finish, cancel, supported: isDictationSupported(),
  };
}
