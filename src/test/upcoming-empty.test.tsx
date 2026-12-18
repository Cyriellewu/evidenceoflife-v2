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
  it('Deadlines: a centred doodle and one line saying how to add one, no lucide icon', async () => {
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty.className).toContain('justify-center');
    expect(empty.querySelector('[data-testid^="doodle-icon-"]')).not.toBeNull();
    expect(empty.querySelector('svg.lucide')).toBeNull();
    expect(empty).toHaveTextContent('Type a deadline below');
  });

  it('Habits: a centred doodle and one line, no lucide icon', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    const empty = await screen.findByTestId('upcoming-empty');
    expect(empty.className).toContain('justify-center');
    expect(empty.querySelector('[data-testid^="doodle-icon-"]')).not.toBeNull();
    expect(empty.querySelector('svg.lucide')).toBeNull();
    expect(empty).toHaveTextContent('Type something repeatable below');
  });
});
