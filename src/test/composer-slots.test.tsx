import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PM audit #27: one composer, slots in a fixed order — [+] [text] [mic] [send] —
// and the same look on every page (glass pill on a phone, ruled line on desktop).

const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'real-user' }, isDemo: false, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));

import { HabitsView } from '@/components/views/HabitsView';
import { DuesView } from '@/components/views/DuesView';
import { StickyNotesView } from '@/components/views/StickyNotesView';
import { LanguageProvider } from '@/hooks/useLanguage';

class FakeRecognition {
  lang = ''; continuous = false; interimResults = false;
  start = vi.fn(); stop = vi.fn(); abort = vi.fn();
}
const w = window as unknown as { webkitSpeechRecognition?: unknown };

/** The composer's controls and text field, in DOM order, by role. */
function slots(box: HTMLElement): string[] {
  return Array.from(box.querySelectorAll('textarea, button')).map((el) => {
    if (el.tagName === 'TEXTAREA') return 'text';
    if (el.getAttribute('data-testid') === 'composer-dictate') return 'mic';
    if (el.hasAttribute('data-send')) return 'send';
    if (el.querySelector('svg.lucide-plus')) return '+';
    return el.getAttribute('aria-label') ?? '?';
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
  w.webkitSpeechRecognition = FakeRecognition;
});
afterEach(() => { cleanup(); delete w.webkitSpeechRecognition; authValue.isDemo = false; });

describe('one composer, fixed slot order', () => {
  it('Deadlines: + · text · mic · send, ruled on desktop', async () => {
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const box = await screen.findByTestId('composer-box');
    expect(slots(box)).toEqual(['+', 'text', 'mic', 'send']);
    expect(box).toHaveAttribute('data-variant', 'ruled');
  });

  it('Habits: the same composer with the mic; no "+" (nothing to attach)', async () => {
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    const box = await screen.findByTestId('composer-box');
    expect(slots(box)).toEqual(['text', 'mic', 'send']);
    expect(box).toHaveAttribute('data-variant', 'ruled');
    expect(within(box).getByRole('button', { name: 'Add habit' })).toBeInTheDocument();
  });

  it('Notes: text · mic · send', async () => {
    authValue.isDemo = true;
    localStorage.setItem('sticky-notes-v2', '[]');
    render(<LanguageProvider><StickyNotesView /></LanguageProvider>);
    const box = within(screen.getByTestId('notes-composer-dock')).getByTestId('composer-box');
    expect(slots(box)).toEqual(['text', 'mic', 'send']);
  });

  it('no mic where the browser has no speech recognition', async () => {
    delete w.webkitSpeechRecognition;
    render(<LanguageProvider><HabitsView /></LanguageProvider>);
    const box = await screen.findByTestId('composer-box');
    expect(slots(box)).toEqual(['text', 'send']);
  });
});
