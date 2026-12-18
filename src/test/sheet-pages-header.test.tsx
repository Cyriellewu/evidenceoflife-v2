import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SheetHeader } from '@/components/sheet/SheetShell';

describe('Notes / Upcoming / Postmarks are pages, not sheets', () => {
  it('their header uses the page title type (Calendar: font-display title3, lg title2) and no reserved close-button padding', () => {
    render(<SheetHeader title="Notes" />);
    const h = screen.getByRole('heading', { name: 'Notes' });
    expect(h.className).toContain('font-display');
    expect(h.className).toContain('text-title3');
    expect(h.className).toContain('lg:text-title2');
    expect(h.className).not.toContain('text-[19px]');
    expect(h.parentElement!.parentElement!.parentElement!.className).not.toContain('pr-[7.5rem]');
  });

  it('the shell keeps SideNav mounted next to every sheet page (sheets render inside <main>, not as an overlay)', () => {
    const shell = readFileSync('src/pages/Index.tsx', 'utf8');
    const sideNavAt = shell.indexOf('<SideNav');
    const mainAt = shell.indexOf('<main ref={mainScrollRef}');
    const notesAt = shell.indexOf("activeSheet === 'notes' &&");
    expect(sideNavAt).toBeGreaterThan(-1);
    expect(sideNavAt).toBeLessThan(mainAt);
    expect(notesAt).toBeGreaterThan(mainAt);
    expect(shell.slice(sideNavAt, mainAt)).not.toMatch(/activeSheet\s*&&\s*null|!activeSheet &&/);
  });
});
