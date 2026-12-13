import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

import { buildRecapClosing, buildYesterdayNudge } from '@/components/views/today/todayHelpers';
import { LifeReplay } from '@/components/views/today/TodayRecapParts';

const at = (h: number, m = 0) => new Date(2026, 3, 8, h, m);
const item = (title: string, h: number, durMin = 30) => ({
  type: 'todo', time: at(h), endTime: at(h, durMin), data: { title },
});

describe('recap copy helpers', () => {
  it('closes today vs a past day, in both languages', () => {
    expect(buildRecapClosing('en', true)).toBe("That's today. Proof you were here.");
    expect(buildRecapClosing('en', false)).toBe('That was the day. Proof you were here.');
    expect(buildRecapClosing('zh', true)).toBe('这就是今天——你活过的证据。');
    expect(buildRecapClosing('zh', false)).toBe('这就是那一天——你活过的证据。');
  });

  it('nudges without counting (no streak pressure)', () => {
    expect(buildYesterdayNudge('en')).not.toMatch(/\d/);
    expect(buildYesterdayNudge('zh')).not.toMatch(/\d/);
  });
});

describe('LifeReplay localOnly (mobile)', () => {
  it('renders an on-device story and never calls the edge function', () => {
    render(
      <LifeReplay
        items={[item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)]}
        lang="en" dateKey="2026-04-08" localOnly className=""
      />,
    );
    expect(screen.getByText(/You started with Morning reset/)).toBeInTheDocument();
    expect(screen.queryByText(/Regenerate/)).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('renders nothing with fewer than 3 events', () => {
    const { container } = render(
      <LifeReplay items={[item('A', 8), item('B', 9)]} lang="en" dateKey="2026-04-08" localOnly />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('translates the on-device story with the 中文 / EN toggle', () => {
    render(
      <LifeReplay
        items={[item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)]}
        lang="en" dateKey="2026-04-08" localOnly className=""
      />,
    );
    fireEvent.click(screen.getByTestId('life-replay-translate'));
    expect(screen.getByText(/今天一共串起了 3 个片段/)).toBeInTheDocument();
    expect(screen.queryByText(/You started with/)).toBeNull();
    expect(screen.getByTestId('life-replay-translate')).toHaveTextContent('EN');
    fireEvent.click(screen.getByTestId('life-replay-translate'));
    expect(screen.getByText(/You started with Morning reset/)).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('LifeReplay translate (AI story)', () => {
  it('asks the edge function again in the other language', async () => {
    invoke.mockReset();
    invoke.mockResolvedValueOnce({ data: { story: 'An English story.' }, error: null });
    invoke.mockResolvedValueOnce({ data: { story: '一段中文回放。' }, error: null });
    render(
      <LifeReplay
        items={[item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)]}
        lang="en" dateKey="2026-04-08" className=""
      />,
    );
    expect(await screen.findByText('An English story.')).toBeInTheDocument();
    expect(invoke.mock.calls[0][1].body.lang).toBe('en');
    fireEvent.click(screen.getByTestId('life-replay-translate'));
    expect(await screen.findByText('一段中文回放。')).toBeInTheDocument();
    await waitFor(() => expect(invoke.mock.calls[1][1].body.lang).toBe('zh'));
  });
});
