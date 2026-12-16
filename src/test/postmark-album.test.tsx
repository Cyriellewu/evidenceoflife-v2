import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));

import { PostmarkAlbumView, postmarkTiltFor } from '@/components/views/PostmarkAlbumView';
import { SideNav } from '@/components/SideNav';
import { MobileNavChrome } from '@/components/MobileNavChrome';
import { STICKER_LAB_PATH, SHEET_KEYS_BY_TAB, sheetGroups, tabForSheet } from '@/components/navConfig';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Moment } from '@/types';

const m = (id: string, date: string, tags: string[], place?: string, createdAt = `${date}T10:00:00.000Z`): Moment =>
  ({ id, date, text: id, createdAt, photos: ['p'], tags, location: place ? { name: place, lat: 1, lng: 2 } : undefined }) as unknown as Moment;

const wrap = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});

describe('Postmark album', () => {
  const moments = [
    m('old', '2026-04-06', ['keepsake'], 'Low Library'),
    m('plain', '2026-04-07', ['life'], 'Park'),
    m('new', '2026-04-08', ['keepsake'], 'Joe Coffee'),
  ];

  it('lists one postmark per keepsake, newest first, from the moments it is given', () => {
    wrap(<PostmarkAlbumView moments={moments} onOpenDate={vi.fn()} />);
    const items = screen.getAllByTestId('postmark-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('aria-label', 'Joe Coffee, Apr 8');
    expect(items[1]).toHaveAttribute('aria-label', 'Low Library, Apr 6');
    const stamp = within(items[0]).getByTestId('postmark-stamp');
    expect(stamp).toHaveTextContent('Joe Coffee');
    expect(stamp.querySelectorAll('circle')).toHaveLength(2); // double ring
    expect(stamp.querySelector('textPath')).not.toBeNull(); // place follows the ring
    expect(stamp.getAttribute('class')).toContain('max-w-[120px]');
    expect(stamp.style.transform).toMatch(/rotate\(-?[\d.]+deg\)/);
  });

  it('keeps the stamp text at or above 13px once the SVG is scaled to its max width', () => {
    wrap(<PostmarkAlbumView moments={moments} onOpenDate={vi.fn()} />);
    const stamp = screen.getAllByTestId('postmark-stamp')[0];
    const maxW = Number(/max-w-\[(\d+)px\]/.exec(stamp.getAttribute('class') ?? '')?.[1]);
    const scale = maxW / 100;
    const sizes = Array.from(stamp.querySelectorAll('text')).map((t) => Number(t.getAttribute('font-size')));
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    for (const size of sizes) expect(size * scale).toBeGreaterThanOrEqual(13);
  });

  it('is the page itself, no card frame, grouped by month, with no dashed empty circles', () => {
    wrap(<PostmarkAlbumView moments={[...moments, m('may', '2026-05-02', ['keepsake'], 'Pier')]} onOpenDate={vi.fn()} />);
    const page = screen.getByTestId('postmark-page');
    expect(page.className).not.toMatch(/rounded-|border|postmark-page/);
    expect(screen.getAllByTestId('postmark-month').map((h) => h.textContent)).toEqual(['May 2026', 'April 2026']);
    expect(screen.getAllByTestId('postmark-item')).toHaveLength(3);
    expect(screen.queryAllByTestId('postmark-empty-slot')).toHaveLength(0);
    expect(page.innerHTML).not.toContain('border-dashed');
  });

  it('a young album shows its stamp and a quiet invitation, no placeholder slots', () => {
    wrap(<PostmarkAlbumView moments={[moments[2]]} onOpenDate={vi.fn()} />);
    expect(screen.getAllByTestId('postmark-item')).toHaveLength(1);
    expect(screen.queryAllByTestId('postmark-empty-slot')).toHaveLength(0);
    expect(screen.getByTestId('postmark-invite')).toHaveTextContent('Room here for your next keepsake.');
  });

  it('tilt is stable and never flat', () => {
    expect(postmarkTiltFor('x')).toBe(postmarkTiltFor('x'));
    for (const id of ['a', 'b', 'c', 'demo-keepsake-1', '']) {
      const t = postmarkTiltFor(id);
      expect(t).not.toBe(0);
      expect(Math.abs(t)).toBeLessThanOrEqual(8);
    }
  });

  it('tapping a postmark opens that day', () => {
    const onOpenDate = vi.fn();
    wrap(<PostmarkAlbumView moments={moments} onOpenDate={onOpenDate} />);
    fireEvent.click(screen.getAllByTestId('postmark-item')[1]);
    expect(onOpenDate).toHaveBeenCalledWith('2026-04-06');
  });

  it('with no keepsake it invites you to cut out the first one', () => {
    wrap(<PostmarkAlbumView moments={[moments[1]]} onOpenDate={vi.fn()} />);
    expect(screen.queryAllByTestId('postmark-item')).toHaveLength(0);
    expect(screen.getByText('Cut out your first keepsake')).toBeInTheDocument();
    expect(screen.queryAllByTestId('postmark-empty-slot')).toHaveLength(0);
    expect(screen.getByTestId('postmark-page').querySelector('[data-testid="doodle-icon-stamp"]')).not.toBeNull();
    expect(screen.getByTestId('postmark-page').innerHTML).not.toContain('border-dashed');
  });
});

describe('Postmarks in the nav, with the sticker tool inside its sheet', () => {
  it('config ends with Postmarks, has no Sticker maker entry, and the lab route stays', () => {
    const items = sheetGroups.flatMap((g) => g.items);
    expect(items.map((i) => i.id)).toEqual(['notes', 'dues', 'food', 'postmarks']);
    expect(items.find((i) => i.id === 'postmarks')).toMatchObject({ shortLabel: 'Postmarks', zh: { shortLabel: '邮戳册' } });
    expect(SHEET_KEYS_BY_TAB.postmarks).toEqual(['postmarks']);
    expect(tabForSheet('postmarks')).toBe('postmarks');
    expect(STICKER_LAB_PATH).toBe('/lab/sticker');
  });

  it('the sidebar has a Postmarks row but no Sticker maker row', () => {
    const onTabChange = vi.fn();
    wrap(<SideNav activeTab="today" onTabChange={onTabChange} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Postmarks' }));
    expect(screen.queryByRole('button', { name: /Sticker maker/ })).toBeNull();
    expect(onTabChange.mock.calls.map((c) => c[0])).toEqual(['postmarks']);
  });

  it('the phone drawer carries Postmarks (no Sticker maker), in Chinese too', () => {
    const { unmount } = wrap(<MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} />);
    let drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('Postmarks')).toBeInTheDocument();
    expect(within(drawer).queryByText('Sticker maker')).toBeNull();
    unmount();
    localStorage.setItem('app-language', 'zh');
    wrap(<MobileNavChrome open onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} />);
    drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('邮戳册')).toBeInTheDocument();
    expect(within(drawer).queryByText('贴纸工具')).toBeNull();
  });

  it('the Postmarks sheet has one "Make a sticker" action that goes to the sticker tool', () => {
    const onMakeSticker = vi.fn();
    const { unmount } = wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} onMakeSticker={onMakeSticker} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make a sticker' }));
    expect(onMakeSticker).toHaveBeenCalledTimes(1);
    unmount();
    localStorage.setItem('app-language', 'zh');
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} onMakeSticker={vi.fn()} />);
    expect(screen.getByRole('button', { name: '做贴纸' })).toBeInTheDocument();
  });
});
