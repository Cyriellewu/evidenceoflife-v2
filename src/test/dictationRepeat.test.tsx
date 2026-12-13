import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDictation } from '@/hooks/useDictation';

type Handler = ((e: unknown) => void) | null;
/** Synthetic engine: like Safari, an ended/aborted instance can't be started again. */
class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = ''; continuous = false; interimResults = false;
  onresult: Handler = null; onend: (() => void) | null = null; onerror: Handler = null;
  started = false; ended = false;
  start = vi.fn(() => {
    if (this.started) throw new Error('InvalidStateError');
    this.started = true;
  });
  stop = vi.fn(); abort = vi.fn(() => { this.ended = true; });
  constructor() { FakeRecognition.instances.push(this); }
  say(text: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
  }
  end() { this.ended = true; this.onend?.(); }
  fail(error: string) { this.onerror?.({ error }); this.end(); }
}
const w = window as unknown as { webkitSpeechRecognition?: unknown };
const last = () => FakeRecognition.instances[FakeRecognition.instances.length - 1];

afterEach(() => { delete w.webkitSpeechRecognition; FakeRecognition.instances = []; });

describe('dictation can be used repeatedly', () => {
  it('start -> result -> finish, then start again produces text from a new instance', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useDictation('en-US'));

    act(() => result.current.start());
    const first = last();
    act(() => first.say('hello world'));
    let text = '';
    act(() => { text = result.current.finish(); });
    expect(text).toBe('hello world');
    first.end(); // late onend from the old engine must be ignored
    expect(result.current.state).toBe('idle');

    act(() => result.current.start());
    const second = last();
    expect(second).not.toBe(first);
    expect(second.start).toHaveBeenCalledTimes(1);
    act(() => second.say('second take'));
    act(() => { text = result.current.finish(); });
    expect(text).toBe('second take');
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it('a late onend/onerror from an old session never disturbs the new one', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useDictation('en-US'));
    act(() => result.current.start());
    const first = last();
    act(() => result.current.cancel());
    act(() => result.current.start());
    act(() => { first.fail('network'); });
    expect(result.current.state).toBe('listening');
    expect(result.current.error).toBeNull();
  });

  it('the engine ending after a pause continues with a fresh instance and keeps the text', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useDictation('en-US'));
    act(() => result.current.start());
    const first = last();
    act(() => first.say('one'));
    act(() => first.end());
    const second = last();
    expect(second).not.toBe(first);
    act(() => second.say('two'));
    let text = '';
    act(() => { text = result.current.finish(); });
    expect(text).toBe('one two');
  });

  it('no-speech keeps listening; a hard error shows and the next tap recovers', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useDictation('en-US'));
    act(() => result.current.start());
    act(() => last().fail('no-speech'));
    expect(result.current.state).toBe('listening');

    act(() => last().fail('not-allowed'));
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('not-allowed');

    act(() => result.current.cancel());
    expect(result.current.state).toBe('idle');
    act(() => result.current.start());
    expect(result.current.state).toBe('listening');
    expect(result.current.error).toBeNull();
    act(() => last().say('works again'));
    let text = '';
    act(() => { text = result.current.finish(); });
    expect(text).toBe('works again');
  });

  it('aborts and detaches on unmount', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const { result, unmount } = renderHook(() => useDictation('en-US'));
    act(() => result.current.start());
    const rec = last();
    unmount();
    expect(rec.abort).toHaveBeenCalled();
    expect(rec.onend).toBeNull();
    expect(rec.onresult).toBeNull();
    expect(rec.onerror).toBeNull();
  });
});
