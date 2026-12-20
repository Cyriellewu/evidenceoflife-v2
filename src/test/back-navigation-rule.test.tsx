import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/hooks/useLanguage';
import { hasBackLayer, resetBackLayersForTests, useBackToClose, useBackToCloseWhileMounted } from '@/hooks/useBackToClose';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { nextPopstate, traverseHistory } from './helpers/history';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
import { MobileNavChrome, EDGE_BACK_WAIT_MS } from '@/components/MobileNavChrome';

// The one rule (src/hooks/useBackToClose.ts): Back undoes exactly the last thing
// you opened; browser Back, the phone's left-edge swipe and the in-app back word
// all do the same, and the edge swipe opens the drawer only with nothing to go back to.

const back = () => act(() => traverseHistory(-1));
const flush = (ms = 30) => act(() => new Promise(resolve => setTimeout(resolve, ms)));
const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });
function edgeSwipe() {
  fireEvent.touchStart(document, touch(6, 420));
  fireEvent.touchMove(document, touch(40, 422));
  fireEvent.touchMove(document, touch(140, 424));
  fireEvent.touchEnd(document, { touches: [] });
}

/** A Map tab with its city card (the owner's New York repro), plus the phone drawer. */
function MapShell({ onDrawer }: { onDrawer: (open: boolean) => void }) {
  const [city, setCity] = useState(false);
  useBackToClose({ field: 'eolMapCity', openKey: city ? 'city' : null, close: () => setCity(false) });
  return (
    <LanguageProvider>
      <MobileNavChrome open={false} onOpenChange={onDrawer} activeTab="map" onTabChange={vi.fn()} />
      <p data-testid="where">{city ? 'New York' : 'globe'}</p>
      <button onClick={() => setCity(true)}>open city</button>
      <button onClick={() => setCity(false)}>back word</button>
    </LanguageProvider>
  );
}

beforeEach(() => {
  resetBackLayersForTests();
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
  window.history.replaceState({ base: true }, '', '/demo-app');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('left-edge swipe means Back one level', () => {
  it('on a city card it returns to the globe and never opens the drawer', async () => {
    const onDrawer = vi.fn();
    render(<MapShell onDrawer={onDrawer} />);
    fireEvent.click(screen.getByText('open city'));
    expect(hasBackLayer()).toBe(true);

    const popped = nextPopstate();
    edgeSwipe();
    await act(() => popped);
    await flush();
    expect(onDrawer).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent('globe');
    expect(window.history.state).toMatchObject({ base: true });
    expect(hasBackLayer()).toBe(false);
  });

  it('does not go back twice when the browser already ran its own Back for the swipe (Safari)', async () => {
    const onDrawer = vi.fn();
    render(<MapShell onDrawer={onDrawer} />);
    fireEvent.click(screen.getByText('open city'));
    const lenWithCity = window.history.length;
    // Safari pops the entry itself during the swipe.
    fireEvent.touchStart(document, touch(6, 420));
    await back();
    fireEvent.touchMove(document, touch(40, 422));
    fireEvent.touchMove(document, touch(140, 424));
    fireEvent.touchEnd(document, { touches: [] });
    const back2 = vi.spyOn(window.history, 'back');
    await flush(EDGE_BACK_WAIT_MS + 50);
    expect(back2).not.toHaveBeenCalled();
    expect(onDrawer).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent('globe');
    expect(window.history.length).toBe(lenWithCity);
  });

  it('at a root page with nothing open it opens the drawer', () => {
    const onDrawer = vi.fn();
    render(<MapShell onDrawer={onDrawer} />);
    const backSpy = vi.spyOn(window.history, 'back');
    edgeSwipe();
    expect(onDrawer).toHaveBeenCalledWith(true);
    expect(backSpy).not.toHaveBeenCalled();
  });

  it('the in-app back word equals Back: it drops the entry, so the next Back is not dead', async () => {
    render(<MapShell onDrawer={vi.fn()} />);
    fireEvent.click(screen.getByText('open city'));
    const popped = nextPopstate();
    fireEvent.click(screen.getByText('back word'));
    await act(() => popped);
    expect(window.history.state).toMatchObject({ base: true });
    expect(window.history.state).not.toHaveProperty('eolMapCity');
  });
});

describe('dialogs are layers too (components/ui)', () => {
  it('Back closes an uncontrolled dialog instead of leaving the page', async () => {
    render(
      <Dialog>
        <DialogTrigger>edit</DialogTrigger>
        <DialogContent aria-describedby={undefined}><DialogTitle>Edit</DialogTitle></DialogContent>
      </Dialog>,
    );
    fireEvent.click(screen.getByText('edit'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(hasBackLayer()).toBe(true);
    await back();
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toMatchObject({ base: true });
  });

  it('a dialog over a sub-page closes alone; the next Back closes the sub-page', async () => {
    function Shell() {
      const [page, setPage] = useState(false);
      const [dlg, setDlg] = useState(false);
      useBackToClose({ field: 'eolProfilePage', openKey: page ? 'settings' : null, close: () => setPage(false) });
      return (
        <>
          <p data-testid="where">{page ? 'settings' : 'me'}</p>
          <button onClick={() => setPage(true)}>settings</button>
          <button onClick={() => setDlg(true)}>confirm</button>
          <Dialog open={dlg} onOpenChange={setDlg}>
            <DialogContent aria-describedby={undefined}><DialogTitle>Sure?</DialogTitle></DialogContent>
          </Dialog>
        </>
      );
    }
    render(<Shell />);
    fireEvent.click(screen.getByText('settings'));
    fireEvent.click(screen.getByText('confirm'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await back();
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('settings');
    await back();
    expect(screen.getByTestId('where')).toHaveTextContent('me');
    expect(window.history.state).toMatchObject({ base: true });
  });
});

describe('never two levels, never a dead Back', () => {
  it('closing one layer while opening another in the same tap keeps the new one open', async () => {
    function Swap() {
      const [a, setA] = useState(false);
      const [b, setB] = useState(false);
      useBackToClose({ field: 'eolA', openKey: a ? 'a' : null, close: () => setA(false) });
      useBackToClose({ field: 'eolB', openKey: b ? 'b' : null, close: () => setB(false) });
      return (
        <>
          <p data-testid="where">{`${a ? 'A' : '-'}${b ? 'B' : '-'}`}</p>
          <button onClick={() => setA(true)}>open a</button>
          <button onClick={() => { setA(false); setB(true); }}>a to b</button>
        </>
      );
    }
    render(<Swap />);
    fireEvent.click(screen.getByText('open a'));
    fireEvent.click(screen.getByText('a to b'));
    await flush();
    expect(screen.getByTestId('where')).toHaveTextContent('-B');
    // One Back closes B and lands on the page under both, not on a stale A entry.
    await back();
    await flush();
    expect(screen.getByTestId('where')).toHaveTextContent('--');
    expect(window.history.state).not.toHaveProperty('eolB');
  });

  it('an overlay rendered only while open (photo viewer) drops its entry when it closes', async () => {
    function Viewer({ onClose }: { onClose: () => void }) {
      useBackToCloseWhileMounted(onClose);
      return <div role="dialog">photo</div>;
    }
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>view</button>
          <button onClick={() => setOpen(false)}>x</button>
          {open && <Viewer onClose={() => setOpen(false)} />}
        </>
      );
    }
    render(<Page />);
    fireEvent.click(screen.getByText('view'));
    expect(Object.keys(window.history.state).some(k => k.startsWith('eolLayer'))).toBe(true);
    // Back closes it.
    await back();
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ base: true });
    // Closing with its X pops the entry too.
    fireEvent.click(screen.getByText('view'));
    const popped = nextPopstate();
    fireEvent.click(screen.getByText('x'));
    await act(() => popped);
    expect(window.history.state).toEqual({ base: true });
    expect(hasBackLayer()).toBe(false);
  });

  it('a marker left on the page entry by an earlier copy of the layer does not make Back dead', async () => {
    // e.g. Calendar's day sheet was open when the tab changed; the entry kept its marker.
    window.history.replaceState({ base: true, eolDaySheet: 'open' }, '', '/demo-app');
    function Sheet() {
      const [open, setOpen] = useState(false);
      useBackToClose({ field: 'eolDaySheet', openKey: open ? 'open' : null, close: () => setOpen(false) });
      return (
        <>
          <p data-testid="where">{open ? 'sheet' : 'page'}</p>
          <button onClick={() => setOpen(true)}>open</button>
        </>
      );
    }
    render(<Sheet />);
    fireEvent.click(screen.getByText('open'));
    await back();
    await flush();
    expect(screen.getByTestId('where')).toHaveTextContent('page');
    expect(window.history.state).toEqual({ base: true });
  });

  it('a dialog that opens a moment after the photo viewer closed (lazy Postcard) stays open', async () => {
    function Viewer({ onClose }: { onClose: () => void }) {
      useBackToCloseWhileMounted(onClose);
      return <div data-testid="viewer">photo</div>;
    }
    function Page() {
      const [viewer, setViewer] = useState(false);
      const [postcard, setPostcard] = useState(false);
      return (
        <>
          <button onClick={() => setViewer(true)}>view</button>
          {/* Postcard action: close the viewer now, the sheet mounts after its chunk loads. */}
          <button onClick={() => { setViewer(false); setTimeout(() => setPostcard(true), 0); }}>postcard</button>
          {viewer && <Viewer onClose={() => setViewer(false)} />}
          <Dialog open={postcard} onOpenChange={setPostcard}>
            <DialogContent aria-describedby={undefined}><DialogTitle>Postcard</DialogTitle></DialogContent>
          </Dialog>
        </>
      );
    }
    render(<Page />);
    fireEvent.click(screen.getByText('view'));
    fireEvent.click(screen.getByText('postcard'));
    await flush(80);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(Object.keys(window.history.state).some(k => k.startsWith('eolLayer'))).toBe(true);
    // One Back closes the postcard and lands on the page: the viewer's entry is already gone.
    await back();
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ base: true });
  });
});
