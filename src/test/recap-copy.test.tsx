import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

import { buildRecapClosing } from '@/components/views/today/todayHelpers';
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
});

describe('LifeReplay localOnly (mobile)', () => {
  it('renders an on-device story and never calls the edge function', () => {
    render(
      <LifeReplay
        items={[item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)]}
        lang="en" dateKey="2026-04-08" localOnly className=""
      />,
    );
    expect(screen.getByText(/\u201cMorning reset\u201d/)).toBeInTheDocument();
    expect(screen.queryByText(/Regenerate/)).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('renders nothing with fewer than 3 events', () => {
    const { container } = render(
      <LifeReplay items={[item('A', 8), item('B', 9)]} lang="en" dateKey="2026-04-08" localOnly />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('tells the on-device story in the app language, with no 中文 / EN toggle', () => {
    const items = [item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)];
    const { rerender } = render(<LifeReplay items={items} lang="en" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.getByText(/\u201cMorning reset\u201d/)).toBeInTheDocument();
    expect(screen.queryByTestId('life-replay-translate')).toBeNull();
    rerender(<LifeReplay items={items} lang="zh" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.getByText(/今天记下了3个瞬间/)).toBeInTheDocument();
    expect(screen.queryByText(/\u201cMorning reset\u201d/)).toBeNull();
    expect(screen.queryByTestId('life-replay-translate')).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('LifeReplay follows the app language (AI story)', () => {
  it('asks the edge function again when the app language changes', async () => {
    invoke.mockReset();
    invoke.mockResolvedValueOnce({ data: { story: 'An English story.' }, error: null });
    invoke.mockResolvedValueOnce({ data: { story: '一段中文回放。' }, error: null });
    const items = [item('Morning reset', 8), item('Deep work', 10), item('Walk', 17)];
    const { rerender } = render(<LifeReplay items={items} lang="en" dateKey="2026-04-08" className="" />);
    expect(await screen.findByText('An English story.')).toBeInTheDocument();
    expect(invoke.mock.calls[0][1].body.lang).toBe('en');
    expect(screen.queryByTestId('life-replay-translate')).toBeNull();
    rerender(<LifeReplay items={items} lang="zh" dateKey="2026-04-08" className="" />);
    expect(await screen.findByText('一段中文回放。')).toBeInTheDocument();
    await waitFor(() => expect(invoke.mock.calls[1][1].body.lang).toBe('zh'));
  });
});
