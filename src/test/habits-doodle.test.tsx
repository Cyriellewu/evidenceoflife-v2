import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { HabitsView } from '@/components/views/HabitsView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { sketchBlock } from '@/components/views/today/DayDistributionChart';

async function addHabit(title: string) {
  const input = screen.getByPlaceholderText('New habit…');
  fireEvent.change(input, { target: { value: title } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await screen.findByText(title);
}

beforeEach(() => { localStorage.setItem('app-language', 'en'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('HabitsView doodle marks', () => {
  it('check button shows + when unmet and a doodle tick (no glyph) when met', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    await addHabit('Stretch');
    const tile = screen.getByTestId('habit-tile');
    const check = within(tile).getByRole('button', { name: 'Check in: Stretch' });
    expect(check).toHaveTextContent('+');
    expect(within(check).queryByTestId('doodle-check')).toBeNull();
    fireEvent.click(check);
    const undo = await screen.findByRole('button', { name: 'Undo check-in: Stretch' });
    expect(within(undo).getByTestId('doodle-check')).toBeInTheDocument();
    expect(undo.textContent).not.toContain('✓');
    expect(undo.textContent).not.toContain('+');
  });

  it('draws the 7-day strip as seven ink dots, hollow dashed when not done', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    await addHabit('Walk');
    const strip = screen.getByTestId('habit-week-dots');
    let dots = within(strip).getAllByTestId('doodle-node');
    expect(dots).toHaveLength(7);
    dots.forEach(d => expect(d.querySelector('path')?.getAttribute('stroke-dasharray')).toBe('2 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Check in: Walk' }));
    await screen.findByRole('button', { name: 'Undo check-in: Walk' });
    dots = within(screen.getByTestId('habit-week-dots')).getAllByTestId('doodle-node');
    expect(dots).toHaveLength(7);
    const filled = dots.filter(d => d.querySelector('path')?.getAttribute('stroke-dasharray') !== '2 2');
    expect(filled.length).toBeGreaterThanOrEqual(1);
    expect(filled[0].querySelector('path')?.getAttribute('fill')).toMatch(/^hsl\(var\(--habit-hue-/);
  });

  it('renders This week as seven off-square inked bars with only today hatched', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    await addHabit('Read');
    const bars = screen.getAllByTestId('habit-week-bar');
    expect(bars).toHaveLength(7);
    const today = bars.filter(b => b.getAttribute('data-today') === 'true');
    expect(today).toHaveLength(1);
    expect(today[0].querySelector('[data-testid="habit-week-bar-hatch"]')).not.toBeNull();
    expect(today[0].querySelector('path')?.getAttribute('fill')).toBe('hsl(var(--habit-hue-peach))');
    expect(screen.getAllByTestId('habit-week-bar-hatch')).toHaveLength(1);
    // Off-square: left edge x differs between the two bottom/top corners of the quad.
    const d = bars[0].querySelector('path')!.getAttribute('d')!;
    expect(d).toBe(d.replace(/\s+/g, ' '));
    const nums = d.match(/-?\d+\.\d+/g)!.map(Number);
    expect(nums[0]).not.toBe(nums[2]);
  });

  it('shares the sketchBlock path generator with the distribution chart', () => {
    expect(sketchBlock(0, 0, 0, 10, 0, 10)).toBe(sketchBlock(0, 0, 0, 10, 0, 10));
    expect(sketchBlock(0, 0, 0, 10, 0, 10)).toMatch(/^M.* Z$/);
  });
});
