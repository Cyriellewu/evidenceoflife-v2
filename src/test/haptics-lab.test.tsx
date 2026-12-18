import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import HapticsLab, { HAPTIC_METHODS } from '@/pages/HapticsLab';

describe('/lab/haptics', () => {
  it('offers every haptic method plus a real switch, and shows the environment', () => {
    render(<MemoryRouter><HapticsLab /></MemoryRouter>);
    for (const m of HAPTIC_METHODS) expect(screen.getByTestId(`haptic-${m.id}`)).toBeInTheDocument();
    expect(screen.getByTestId('haptic-real-switch')).toHaveAttribute('switch');
    expect(screen.getByText('standalone')).toBeInTheDocument();
  });

  it('tapping a method runs it without throwing and reports it', () => {
    const vib = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vib, configurable: true });
    render(<MemoryRouter><HapticsLab /></MemoryRouter>);
    for (const m of HAPTIC_METHODS) fireEvent.click(screen.getByTestId(`haptic-${m.id}`));
    expect(vib).toHaveBeenCalled();
    expect(screen.getByText(/Last tapped: E/)).toBeInTheDocument();
    expect(document.head.querySelector('input[switch]')).toBeNull();
  });
});
