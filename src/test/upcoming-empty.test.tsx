import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'real-user' }, isDemo: false, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { HabitsView } from '@/components/views/HabitsView';
import { DuesView } from '@/components/views/DuesView';
import { LanguageProvider } from '@/hooks/useLanguage';

beforeEach(() => { localStorage.clear(); localStorage.setItem('app-language', 'en'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Not rendered as the demo: the demo now seeds sample deadlines (see buildDemoDues),
// so the empty state is exercised for a signed-in account with nothing saved.
describe('Upcoming empty states', () => {
  // Shared empty state (PM audit #14): one quiet handwritten line, top-left, no icon, not centred in a void.
  const expectQuietLine = (empty: HTMLElement) => {
    expect(empty.className).not.toMatch(/justify-center|items-center|text-center/);
    expect(empty.querySelector('svg')).toBeNull();
    expect(empty.querySelectorAll('p')).toHaveLength(1);
    expect(empty.querySelector('p')!.className).toMatch(/font-handwriting.*text-subhead.*text-muted-foreground/);
  };

  it('Deadlines: one short quiet line, top-left', async () => {
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expectQuietLine(empty);
    expect(empty).toHaveTextContent('Nothing due. Add one below.');
  });

  it('Chinese: the short line and a placeholder short enough for a 375px phone', async () => {
    localStorage.setItem('app-language', 'zh');
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty).toHaveTextContent('暂时没有截止，在下面加一个。');
    // Was "加个截止任务，比如「周五交论文」", cut mid-character on the owner's phone.
    expect(screen.getByPlaceholderText('比如：周五交论文')).toBeInTheDocument();
  });

  it('Habits: the same one quiet line, top-left', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expectQuietLine(empty);
    expect(empty).toHaveTextContent('No habits yet. Add one below.');
  });
});
