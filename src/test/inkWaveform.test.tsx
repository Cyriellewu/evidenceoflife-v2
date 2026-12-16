import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Composer } from '@/components/composer/Composer';
import { inkWavePath, staticInkWavePath } from '@/components/InkWaveform';

describe('inkWavePath', () => {
  it('amplitude 0 and 1 give different paths', () => {
    expect(inkWavePath({ amplitude: 0, seed: 3 })).not.toBe(inkWavePath({ amplitude: 1, seed: 3 }));
  });
  it('is deterministic per seed and differs between seeds', () => {
    expect(inkWavePath({ amplitude: 0.5, phase: 1, seed: 7 })).toBe(inkWavePath({ amplitude: 0.5, phase: 1, seed: 7 }));
    expect(inkWavePath({ amplitude: 0.5, seed: 7 })).not.toBe(inkWavePath({ amplitude: 0.5, seed: 8 }));
  });
  it('the static reduced-motion line never changes', () => {
    expect(staticInkWavePath(3)).toBe(staticInkWavePath(3));
    expect(staticInkWavePath(3)).toMatch(/^M /);
  });
});

type Handler = ((e: unknown) => void) | null;
class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = ''; continuous = false; interimResults = false;
  onresult: Handler = null; onend: (() => void) | null = null; onerror: Handler = null; onspeechstart: (() => void) | null = null;
  start = vi.fn(); stop = vi.fn(); abort = vi.fn();
  constructor() { FakeRecognition.last = this; }
}
const w = window as unknown as { webkitSpeechRecognition?: unknown };

function Harness() {
  const [v, setV] = useState('');
  return <Composer value={v} onChange={setV} onSubmit={() => {}} placeholder="Write" dictation dictationLang="en-US" />;
}

describe('composer listening waveform', () => {
  afterEach(() => { delete w.webkitSpeechRecognition; vi.unstubAllGlobals(); });

  it('shows the ink waveform while listening and removes it on stop', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    render(<Harness />);
    expect(screen.queryByTestId('ink-waveform')).toBeNull();
    fireEvent.click(screen.getByTestId('composer-dictate'));
    expect(screen.getByTestId('ink-waveform')).toBeInTheDocument();
    act(() => FakeRecognition.last!.onspeechstart?.());
    fireEvent.click(screen.getByRole('button', { name: 'Discard dictation' }));
    expect(screen.queryByTestId('ink-waveform')).toBeNull();
    expect(FakeRecognition.last!.abort).toHaveBeenCalled();
  });

  it('is a static line under prefers-reduced-motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }));
    w.webkitSpeechRecognition = FakeRecognition;
    render(<Harness />);
    fireEvent.click(screen.getByTestId('composer-dictate'));
    expect(screen.getByTestId('ink-waveform').getAttribute('data-motion')).toBe('static');
  });
});
