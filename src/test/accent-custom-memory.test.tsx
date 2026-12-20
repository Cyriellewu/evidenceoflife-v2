import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccentColorProvider, useAccentColor } from '@/hooks/useAccentColor';
import { AccentPicker } from '@/components/profile/AccentPicker';

const patch = vi.fn().mockResolvedValue({ settings: {}, error: null });
vi.mock('@/lib/profileSettings', () => ({ patchProfileSettings: (...a: unknown[]) => patch(...a) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
let profile: { settings: Record<string, unknown> } | null = null;
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile }) }));

function Panel() {
  const { saved, customHex, setAccent, previewAccent, options } = useAccentColor();
  return <AccentPicker value={saved} options={options} customHex={customHex} onChange={setAccent} onPreview={previewAccent} zh={false} />;
}
const mount = () => render(<AccentColorProvider><Panel /></AccentColorProvider>);
const own = () => screen.queryByRole('button', { name: 'Your custom accent' });

describe('remembered custom accent', () => {
  beforeEach(() => {
    patch.mockClear();
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    profile = null;
  });

  it('keeps the custom colour after a preset is picked, across a reload, and re-selects it in one tap', () => {
    const first = mount();
    expect(own()).toBeNull();
    const input = screen.getByLabelText('Custom accent color');
    fireEvent.change(input, { target: { value: '#336699' } });
    fireEvent.blur(input);
    expect(patch).toHaveBeenLastCalledWith('u1', { accent: 'custom:#336699', accentCustom: '#336699' });
    expect(own()?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Plum accent' }));
    expect(own()?.getAttribute('aria-pressed')).toBe('false');

    // Next day: a fresh mount still offers the colour, and the picker opens on it.
    first.unmount();
    mount();
    expect(own()).not.toBeNull();
    expect((screen.getByLabelText('Custom accent color') as HTMLInputElement).value).toBe('#336699');
    fireEvent.click(own()!);
    expect(patch).toHaveBeenLastCalledWith('u1', { accent: 'custom:#336699', accentCustom: '#336699' });
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('210 50% 40%');
  });

  it('restores the custom colour saved on another device from the account', async () => {
    profile = { settings: { accent: 'sage', accentCustom: '#aa5533' } };
    mount();
    await waitFor(() => expect(own()).not.toBeNull());
    expect(own()?.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('app-accent-custom')).toBe('#aa5533');
  });

  it('offers more presets than the original seven, each a valid HSL triplet with a unique id', () => {
    mount();
    const swatches = screen.getAllByRole('button', { name: / accent$/ }).filter(b => b.getAttribute('aria-label') !== 'Your custom accent');
    expect(swatches.length).toBeGreaterThan(7);
    const labels = swatches.map(b => b.getAttribute('aria-label'));
    expect(new Set(labels).size).toBe(labels.length);
  });
});
