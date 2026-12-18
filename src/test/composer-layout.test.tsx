import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Composer } from '@/components/composer/Composer';

vi.mock('@/hooks/useDictation', () => ({
  useDictation: () => ({
    state: 'idle', supported: true, finals: '', interim: '', pulse: 0, error: null, lang: 'en-US',
    start: vi.fn(), cancel: vi.fn(), finish: vi.fn(() => ''), setLang: vi.fn(),
  }),
}));

function Harness({ initial = '', longPress }: { initial?: string; longPress?: () => void }) {
  const [v, setV] = useState(initial);
  return (
    <div>
      <Composer value={v} onChange={setV} onSubmit={() => {}} placeholder="Write" sendLabel="Send" dictation onSendLongPress={longPress} />
      <button type="button">elsewhere</button>
    </div>
  );
}

const layout = () => screen.getByTestId('composer-box').getAttribute('data-layout');

describe('Composer leading + button', () => {
  it('focusing the leading button does not swap the layout (so its tap is not lost)', () => {
    render(<Composer value="" onChange={() => {}} onSubmit={() => {}} placeholder="Write" leading={<button type="button" aria-label="Add">+</button>} />);
    expect(layout()).toBe('slim');
    fireEvent.focus(screen.getByLabelText('Add'));
    expect(layout()).toBe('slim');
    expect(screen.getByTestId('composer-leading')).toContainElement(screen.getByLabelText('Add'));
  });
});

describe('Composer layout', () => {
  it('is a slim single row by default with exactly two trailing buttons: mic and send', () => {
    render(<Harness />);
    expect(layout()).toBe('slim');
    const trailing = screen.getByTestId('composer-trailing');
    const buttons = Array.from(trailing.querySelectorAll('button'));
    expect(buttons).toHaveLength(2);
    expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['Dictate', 'Send']);
    // The only other control is the textarea; no "+" or camera.
    expect(screen.getByTestId('composer-box').querySelectorAll('button')).toHaveLength(2);
    expect(screen.queryByLabelText(/add photo|more options|^add$/i)).toBeNull();
  });

  it('expands on focus', () => {
    render(<Harness />);
    fireEvent.focus(screen.getByPlaceholderText('Write'));
    expect(layout()).toBe('expanded');
    expect(screen.getByTestId('composer-trailing').querySelectorAll('button')).toHaveLength(2);
  });

  it('collapses on blur when empty', () => {
    render(<Harness />);
    const input = screen.getByPlaceholderText('Write');
    fireEvent.focus(input);
    expect(layout()).toBe('expanded');
    fireEvent.blur(input);
    expect(layout()).toBe('slim');
  });

  it('stays expanded on blur while there is text', () => {
    render(<Harness initial="draft" />);
    const input = screen.getByPlaceholderText('Write');
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(layout()).toBe('expanded');
  });

  it('does not collapse when focus moves to a button inside the composer', () => {
    render(<Harness />);
    const input = screen.getByPlaceholderText('Write');
    fireEvent.focus(input);
    fireEvent.blur(input, { relatedTarget: screen.getByLabelText('Dictate') });
    expect(layout()).toBe('expanded');
  });

  it('long-pressing send runs the long-press action even with an empty draft', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    render(<Harness longPress={onLongPress} />);
    const wrapper = screen.getByLabelText('Send').parentElement!;
    fireEvent.pointerDown(wrapper);
    act(() => { vi.advanceTimersByTime(500); });
    expect(onLongPress).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
