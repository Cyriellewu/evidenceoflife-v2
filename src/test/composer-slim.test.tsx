import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '@/components/composer/Composer';

vi.mock('@/hooks/useDictation', () => ({
  useDictation: () => ({
    state: 'idle', supported: true, finals: '', interim: '', pulse: 0, error: null, lang: 'en-US',
    start: vi.fn(), cancel: vi.fn(), finish: vi.fn(() => ''), setLang: vi.fn(),
  }),
}));

function Harness({ slim, onSubmit = () => {} }: { slim?: boolean; onSubmit?: () => void }) {
  const [v, setV] = useState('');
  return <Composer value={v} onChange={setV} onSubmit={onSubmit} placeholder="Add a task" slim={slim} dictation />;
}

const layout = () => screen.getByTestId('composer-box').getAttribute('data-layout');

// jsdom has no layout: fake a field that is one line tall until the text is long.
const LONG = 'a very long task title that would wrap onto a second line in the field';
const scrollHeight = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get');
afterEach(() => scrollHeight.mockReset());

describe('Composer slim (task composer)', () => {
  it('stays one slim row on focus and while typing a short task, with mic and send on the same row', () => {
    scrollHeight.mockImplementation(function (this: HTMLTextAreaElement) { return this.value.length > 40 ? 66 : 22; });
    render(<Harness slim />);
    const input = screen.getByPlaceholderText('Add a task');
    fireEvent.focus(input);
    expect(layout()).toBe('slim');
    fireEvent.change(input, { target: { value: 'Call the dentist' } });
    expect(layout()).toBe('slim');
    const row = screen.getByTestId('composer-trailing');
    expect(row.querySelectorAll('button')).toHaveLength(2);
    expect(input.parentElement).toContainElement(row);
  });

  it('opens to the two-row layout only when the text wraps, and keeps all of the text', () => {
    scrollHeight.mockImplementation(function (this: HTMLTextAreaElement) { return this.value.length > 40 ? 66 : 22; });
    render(<Harness slim />);
    const input = screen.getByPlaceholderText('Add a task') as HTMLTextAreaElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: LONG } });
    expect(layout()).toBe('expanded');
    expect(input.value).toBe(LONG);
    // Latched while editing; resets once emptied.
    fireEvent.change(input, { target: { value: 'short' } });
    expect(layout()).toBe('expanded');
    fireEvent.change(input, { target: { value: '' } });
    expect(layout()).toBe('slim');
  });

  it('Enter still submits from the slim row', () => {
    scrollHeight.mockReturnValue(22);
    const onSubmit = vi.fn();
    render(<Harness slim onSubmit={onSubmit} />);
    const input = screen.getByPlaceholderText('Add a task');
    fireEvent.change(input, { target: { value: 'Call the dentist' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('the default composer still expands on focus', () => {
    scrollHeight.mockReturnValue(22);
    render(<Harness />);
    fireEvent.focus(screen.getByPlaceholderText('Add a task'));
    expect(layout()).toBe('expanded');
  });
});
