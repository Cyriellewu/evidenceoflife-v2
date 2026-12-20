import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccentColorProvider, useAccentColor } from '@/hooks/useAccentColor';
import { AccentPicker } from '@/components/profile/AccentPicker';

const patch = vi.fn().mockResolvedValue({ settings: {}, error: null });
vi.mock('@/lib/profileSettings', () => ({ patchProfileSettings: (...a: unknown[]) => patch(...a) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));

// Wired the way SettingsPanel wires it.
function Panel() {
  const { saved, setAccent, previewAccent, options } = useAccentColor();
  return <AccentPicker value={saved} options={options} onChange={setAccent} onPreview={previewAccent} zh={false} />;
}
const mount = () => render(<AccentColorProvider><Panel /></AccentColorProvider>);
const colorInput = () => screen.getByLabelText('Custom accent color');

describe('custom accent drag', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    patch.mockClear();
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });
  afterEach(() => vi.useRealTimers());

  it('previews every input event but saves to the account exactly once', () => {
    mount();
    const hexes = ['#336601', '#336622', '#336644', '#336666', '#336688', '#3366aa'];
    for (const hex of hexes) {
      fireEvent.change(colorInput(), { target: { value: hex } });
      act(() => { vi.advanceTimersByTime(50); });
    }
    // Still dragging: the page already shows the colour, the account has not been written.
    expect(document.documentElement.style.getPropertyValue('--primary')).not.toBe('');
    expect(patch).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(500); });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith('u1', { accent: 'custom:#3366aa', accentCustom: '#3366aa' });
    expect(localStorage.getItem('app-accent')).toBe('custom:#3366aa');
  });

  it('saves immediately when the control loses focus', () => {
    mount();
    fireEvent.change(colorInput(), { target: { value: '#336699' } });
    fireEvent.blur(colorInput());
    expect(patch).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('preset swatches still save immediately', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Plum accent' }));
    expect(patch).toHaveBeenCalledWith('u1', { accent: 'plum' });
  });
});
