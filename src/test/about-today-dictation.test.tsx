import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'zh', t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isDemo: true }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AboutTodaySplit } from '@/components/today/AboutTodaySplit';
import { NO_SOUND_HINT_MS } from '@/components/composer/Composer';
import { dictationErrorKey } from '@/hooks/useDictation';

// The owner tapped the mic in "About today" on an iPhone and nothing happened.
// The old field treated the hook's 'error' state as still listening: no message,
// the text box locked read-only, and a busy or muted mic (no audio, no error)
// looked exactly like an idle mic. These pin every failure to a visible line.

type Handler = ((e: unknown) => void) | null;
class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = ''; continuous = false; interimResults = false;
  onresult: Handler = null; onend: (() => void) | null = null; onerror: Handler = null;
  start = vi.fn(); stop = vi.fn(); abort = vi.fn();
  constructor() { FakeRecognition.last = this; }
  emit(text: string, final: boolean) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: final, 0: { transcript: text } }] });
  }
}
const w = window as unknown as { webkitSpeechRecognition?: unknown };
const groups = [{ index: 0, start: '11:42', end: '11:57', place: null, photos: 2 }];

function renderIt() {
  render(<AboutTodaySplit groups={groups} onSplit={() => {}} />);
  // At rest it is one small text action; the field opens on tap.
  fireEvent.click(screen.getByTestId('about-today-open'));
}

describe('About today dictation', () => {
  beforeEach(() => { w.webkitSpeechRecognition = FakeRecognition; localStorage.removeItem('eol-dictation-lang'); });
  afterEach(() => { delete w.webkitSpeechRecognition; vi.useRealTimers(); });

  it('starts the recognizer synchronously inside the tap (iOS needs the user gesture) and shows it is listening', () => {
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    expect(FakeRecognition.last?.start).toHaveBeenCalledTimes(1);
    expect(FakeRecognition.last?.lang).toBe('zh-CN');
    expect(screen.getByTestId('dictation-panel')).toBeInTheDocument();
    expect(screen.getByText('正在听…')).toBeInTheDocument();
  });

  it.each([
    ['audio-capture', 'dictation.errBusy'],
    ['not-allowed', 'dictation.errPermission'],
    ['service-not-allowed', 'dictation.errService'],
    ['network', 'dictation.errNetwork'],
    ['something-new', 'dictation.errOther'],
  ])('a %s error is said in plain words, not left looking like listening', (code, key) => {
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    act(() => FakeRecognition.last!.onerror?.({ error: code }));
    expect(screen.getByTestId('dictation-error').textContent).toBe(key);
    // ✕ closes it and the field is editable again.
    fireEvent.click(screen.getByRole('button', { name: 'Discard dictation' }));
    expect(screen.queryByTestId('dictation-error')).toBeNull();
    const box = screen.getByTestId('about-today-text') as HTMLTextAreaElement;
    expect(box.readOnly).toBe(false);
    fireEvent.change(box, { target: { value: '去了图书馆' } });
    expect(box.value).toBe('去了图书馆');
  });

  it('a start() that throws is shown too', () => {
    class Throws extends FakeRecognition { start = vi.fn(() => { throw new Error('InvalidStateError'); }); }
    w.webkitSpeechRecognition = Throws;
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    expect(screen.getByTestId('dictation-error').textContent).toBe('dictation.errOther');
  });

  it('says so when nothing is heard (mic taken by a call: no audio and no error)', () => {
    vi.useFakeTimers();
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    // The engine ends after silence and the hook restarts it: still nothing heard.
    act(() => { FakeRecognition.last!.onerror?.({ error: 'no-speech' }); FakeRecognition.last!.onend?.(); });
    expect(screen.queryByTestId('dictation-no-sound')).toBeNull();
    act(() => { vi.advanceTimersByTime(NO_SOUND_HINT_MS + 10); });
    expect(screen.getByTestId('dictation-no-sound').textContent).toBe('dictation.noSound');
    // Words arrive: the hint gives way to them.
    act(() => FakeRecognition.last!.emit('先去了图书馆', false));
    expect(screen.queryByTestId('dictation-no-sound')).toBeNull();
    expect(screen.getByText(/先去了图书馆/)).toBeInTheDocument();
  });

  it('a second listening after speech still warns when nothing is heard', () => {
    vi.useFakeTimers();
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    act(() => FakeRecognition.last!.emit('你好', true));
    fireEvent.click(screen.getByRole('button', { name: 'Discard dictation' }));
    fireEvent.click(screen.getByTestId('composer-dictate'));
    act(() => { vi.advanceTimersByTime(NO_SOUND_HINT_MS + 10); });
    expect(screen.getByTestId('dictation-no-sound')).toBeInTheDocument();
  });

  it('✓ puts the words in the field, ready to split', () => {
    renderIt();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    act(() => FakeRecognition.last!.emit('先去了图书馆，然后去公园', true));
    fireEvent.click(screen.getByRole('button', { name: 'Insert dictation' }));
    expect((screen.getByTestId('about-today-text') as HTMLTextAreaElement).value).toBe('先去了图书馆，然后去公园');
    expect((screen.getByTestId('about-today-split') as HTMLButtonElement).disabled).toBe(false);
  });

  it('maps every engine error code to a message key', () => {
    expect(dictationErrorKey('language-not-supported')).toBe('dictation.errLanguage');
    expect(dictationErrorKey('start-failed')).toBe('dictation.errOther');
  });
});
