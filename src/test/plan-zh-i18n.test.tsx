import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Owner report: with the app in Chinese, the Plan list's section names
// (Anytime / Morning / Afternoon / Evening) and the timeline's empty-state hint
// stayed English. Root cause: the section labels were hardcoded English and the
// timeline hint fell back to English because its keys were missing in zh.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { PlanView } from '@/components/views/PlanView';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { useTodos } from '@/hooks/useTodos';
import { LanguageProvider } from '@/hooks/useLanguage';

const DATE = '2026-06-10';

function Harness() {
  const api = useTodos(DATE, { sideEffects: false });
  return (
    <PlanView
      date={DATE}
      todos={api.todos}
      pastDayOpenTodos={api.pastDayOpenTodos}
      stepsByParent={api.stepsByParent}
      toggleRecurring={api.toggleRecurring}
      addTodo={api.addTodo}
      updateTodo={api.updateTodo}
      deleteTodo={api.deleteTodo}
      restoreTodo={api.restoreTodo}
      addStep={api.addStep}
      toggleStep={api.toggleStep}
      deleteStep={api.deleteStep}
      startStepTimer={api.startStepTimer}
      stopStepTimer={api.stopStepTimer}
      updateStepPlanTime={api.updateStepPlanTime}
      updateStepTitle={api.updateStepTitle}
      updateStepLink={api.updateStepLink}
    />
  );
}

const ENGLISH_SECTIONS = /\b(Anytime|Morning|Afternoon|Evening)\b/;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 2000, width: 600, height: 2000, toJSON: () => ({}) } as DOMRect,
  );
  localStorage.setItem('app-language', 'zh');
  localStorage.setItem('plan-list-default', 'grouped');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe('Plan in Chinese', () => {
  it('names the list sections in Chinese, with the same words as Recap', async () => {
    render(<LanguageProvider><Harness /></LanguageProvider>);
    await screen.findByText('随时');
    for (const name of ['随时', '上午', '下午', '晚上']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(document.body.textContent).not.toMatch(ENGLISH_SECTIONS);
    // Status and work-type chips around the tasks are Chinese too.
    expect(screen.queryByText('Planned')).toBeNull();
  });

  it('shows the empty timeline hint and sample block in Chinese', () => {
    render(
      <LanguageProvider>
        <PlanTimelineView todos={[]} moments={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
      </LanguageProvider>,
    );
    expect(screen.getByText('拖拽任务到这里')).toBeInTheDocument();
    expect(screen.getByText('左边是任务清单，拖到这边就排进今天的计划。')).toBeInTheDocument();
    expect(screen.getByText('示例任务')).toBeInTheDocument();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Left side is your task list|Example task|\bPlan\b/);
    expect(text).not.toMatch(ENGLISH_SECTIONS);
  });
});

describe('dictionary', () => {
  const source = readFileSync(resolve(__dirname, '../hooks/useLanguage.tsx'), 'utf8');
  const entries = [...source.matchAll(/^\s*'([^']+)':\s*\{([^\n]*)\},?$/gm)];

  it('every one-line entry has both a zh and an en string', () => {
    expect(entries.length).toBeGreaterThan(200);
    const missing = entries
      .filter(([, , body]) => !/\bzh:\s*['"`]/.test(body) || !/\ben:\s*['"`]/.test(body))
      .map(([, key]) => key);
    expect(missing).toEqual([]);
  });

  it('has no duplicate keys (a later duplicate silently wins)', () => {
    const keys = [...source.matchAll(/^\s*'([^']+)':\s*\{/gm)].map((m) => m[1]);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    expect(dupes).toEqual([]);
  });

  it('every literal key the app looks up exists, so zh never falls back to English', () => {
    const keys = new Set([...source.matchAll(/^\s*'([^']+)':\s*\{/gm)].map((m) => m[1]));
    const files = import.meta.glob('/src/{components,pages}/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const missing: string[] = [];
    for (const [file, code] of Object.entries(files)) {
      for (const m of code.matchAll(/\b(?:t|tLang|tOr)\(\s*'([a-z][\w]*\.[\w.]+)'/g)) {
        if (!keys.has(m[1])) missing.push(`${file}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
