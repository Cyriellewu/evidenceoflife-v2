import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useBackToClose } from '@/hooks/useBackToClose';
import { nextPopstate, traverseHistory } from './helpers/history';

function Harness() {
  const [tab, setTab] = useState('today');
  const [sheet, setSheet] = useState<string | null>(null);
  useBackToClose({ field: 'eolSheet', openKey: sheet, close: () => setSheet(null), holdKey: tab });
  return (
    <div>
      <p data-testid="where">{`${tab}/${sheet ?? '-'}`}</p>
      <button onClick={() => setSheet('dues')}>open</button>
      <button onClick={() => setSheet('habits')}>switch</button>
      <button onClick={() => setSheet(null)}>close</button>
      <button onClick={() => { setSheet(null); setTab('map'); }}>go map</button>
    </div>
  );
}

const flush = () => act(() => new Promise(resolve => setTimeout(resolve, 30)));
// Back, and wait for its popstate (and the close it triggers) rather than a fixed sleep.
const back = () => act(() => traverseHistory(-1));

beforeEach(() => window.history.replaceState({ base: true }, '', '/demo-app'));
afterEach(cleanup);

describe('useBackToClose', () => {
  it('Back closes the open sub-page and stays on the parent page', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));
    expect(window.history.state).toMatchObject({ eolSheet: 'dues' });

    await back();
    expect(screen.getByTestId('where')).toHaveTextContent('today/-');
    expect(window.location.pathname).toBe('/demo-app');
    expect(window.history.state).toMatchObject({ base: true });
  });

  it('switching within the sub-page reuses its entry', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));
    const len = window.history.length;
    fireEvent.click(screen.getByText('switch'));
    expect(window.history.length).toBe(len);
    expect(window.history.state).toMatchObject({ eolSheet: 'habits' });
    await back();
    expect(screen.getByTestId('where')).toHaveTextContent('today/-');
  });

  it('closing from the UI drops the entry, so the next Back is not wasted', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));
    // Closing from the UI makes the hook call history.back() itself.
    const popped = nextPopstate();
    fireEvent.click(screen.getByText('close'));
    await act(() => popped);
    expect(window.history.state).toMatchObject({ base: true });
    expect(window.history.state).not.toHaveProperty('eolSheet');
    // Reopening and Back still works.
    fireEvent.click(screen.getByText('open'));
    await back();
    expect(screen.getByTestId('where')).toHaveTextContent('today/-');
  });

  it('closing because the tab changed keeps the entry (as tab history), without the sheet marker', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));
    const len = window.history.length;
    fireEvent.click(screen.getByText('go map'));
    await flush();
    expect(window.history.length).toBe(len);
    expect(window.history.state).not.toHaveProperty('eolSheet');
    expect(screen.getByTestId('where')).toHaveTextContent('map/-');
  });
});
