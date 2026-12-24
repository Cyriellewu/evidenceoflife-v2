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
  it('Deadlines: a small centred doodle and one short quiet line, no lucide icon', async () => {
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty.className).toContain('justify-center');
    expect(empty.querySelector('[data-testid^="doodle-icon-"]')).not.toBeNull();
    expect(empty.querySelector('svg.lucide')).toBeNull();
    expect(empty).toHaveTextContent('Nothing due. Add one below.');
    // One quiet line (owner, 2026-12-24): subhead, muted, balanced so it never orphans a word.
    expect(empty.querySelector('p')!.className).toMatch(/text-subhead.*text-muted-foreground|text-muted-foreground.*text-subhead/);
    expect(empty.querySelector('p')!.className).toContain('text-balance');
  });

  it('Chinese: the short line and a placeholder short enough for a 375px phone', async () => {
    localStorage.setItem('app-language', 'zh');
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty).toHaveTextContent('暂时没有截止，在下面加一个。');
    // Was "加个截止任务，比如「周五交论文」", cut mid-character on the owner's phone.
    expect(screen.getByPlaceholderText('比如：周五交论文')).toBeInTheDocument();
  });

  it('Habits: a centred doodle and one line, no lucide icon', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty.className).toContain('justify-center');
    expect(empty.querySelector('[data-testid^="doodle-icon-"]')).not.toBeNull();
    expect(empty.querySelector('svg.lucide')).toBeNull();
    expect(empty).toHaveTextContent('No habits yet. Add one below.');
    expect(empty.querySelector('p')!.className).toContain('text-subhead');
  });
});
