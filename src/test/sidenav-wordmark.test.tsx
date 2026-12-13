import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SideNav } from '@/components/SideNav';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

describe('SideNav wordmark', () => {
  it('sits one step larger than before: text-title1 with an h-8 logo', () => {
    const props = { activeTab: 'today', onTabChange: vi.fn() } as unknown as Parameters<typeof SideNav>[0];
    render(<MemoryRouter><SideNav {...props} /></MemoryRouter>);
    fireEvent.click(screen.getByTitle('Expand sidebar'));
    const mark = screen.getByTestId('sidenav-wordmark');
    expect(mark.className).toContain('text-title1');
    expect(mark.className).not.toContain('text-title2');
    expect(mark.className).toContain('font-brand');
    const logo = mark.closest('button')!.querySelector('img')!;
    expect(logo.className).toContain('h-8');
  });
});
