import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// HabitsView with the real useDues hook in demo mode (no backend): check-in,
// undo and delete all run through the app's real state logic.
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
import { Toaster } from '@/components/ui/toaster';

async function addHabit(title: string) {
  const input = screen.getByPlaceholderText('New habit…');
  fireEvent.change(input, { target: { value: title } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await screen.findByText(title);
}

function renderHabits() {
  render(<LanguageProvider><HabitsView /><Toaster /></LanguageProvider>);
}

beforeEach(() => { localStorage.setItem('app-language', 'en'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('HabitsView check-in', () => {
  it('checks in optimistically, then undoes with the same button', async () => {
    renderHabits();
    await addHabit('Drink water');
    fireEvent.click(screen.getByRole('button', { name: 'Check in: Drink water' }));
    // No pending/stuck state: the tile is done immediately.
    const undo = await screen.findByRole('button', { name: 'Undo check-in: Drink water' });
    expect(screen.getByText('1 of 1 today')).toBeInTheDocument();
    fireEvent.click(undo);
    await screen.findByRole('button', { name: 'Check in: Drink water' });
    // No-shame rule: nothing done yet shows no "0 of 1 today".
    expect(screen.queryByText('0 of 1 today')).toBeNull();
    expect(screen.queryByTestId('habits-done-today')).toBeNull();
  });

  it('shows the done / total count only once something is done', async () => {
    renderHabits();
    await addHabit('Stretch');
    expect(screen.queryByTestId('habits-done-today')).toBeNull();
    expect(screen.getByText('This week')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check in: Stretch' }));
    expect(await screen.findByTestId('habits-done-today')).toHaveTextContent('1/ 1 today');
  });

  it('opens a details card from the tile with check-in, undo and edit', async () => {
    renderHabits();
    await addHabit('Read');
    fireEvent.click(screen.getByTestId('habit-tile'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Undo check-in' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Undo check-in' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo check-in' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Undo check-in' })).toBeDisabled());
    expect(within(dialog).getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
  });

  it('deletes the habit only from the details card and only after confirming', async () => {
    renderHabits();
    await addHabit('Stretch');
    // The tile itself has no delete control.
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('habit-tile'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete habit' }));
    // Confirmation shown; habit still exists until confirmed.
    const confirm = await screen.findByRole('alertdialog');
    expect(screen.getAllByText('Stretch').length).toBeGreaterThan(0);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getAllByText('Stretch').length).toBeGreaterThan(0);

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete habit' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete habit' }));
    await waitFor(() => expect(screen.queryByTestId('habit-tile')).not.toBeInTheDocument());
  });

  it('lets the habit name use the full tile width and wrap instead of ellipsizing', async () => {
    renderHabits();
    await addHabit('anthropic');
    const name = screen.getByTestId('habit-name');
    expect(name.className).toContain('line-clamp-2');
    expect(name.className).toContain('min-w-0');
    expect(name.className).not.toMatch(/\btruncate\b/);
    expect(name.className).not.toMatch(/\bpr-\d/);
    expect(name.parentElement?.className ?? '').not.toMatch(/\bpr-\d|max-w/);
  });
});
