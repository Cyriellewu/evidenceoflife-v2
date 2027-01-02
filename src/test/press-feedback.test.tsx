import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SlashedTabs } from '@/components/SlashedTabs';

// Smoothness audit #8: one press style for tappable chrome, no iOS grey tap box.
const css = readFileSync('src/index.css', 'utf8');

describe('press feedback', () => {
  it('defines one .pressable style that dims on press with the press duration', () => {
    expect(css).toMatch(/\.pressable:active:not\(:disabled\)\s*\{\s*opacity:\s*0\.6;\s*transition-duration:\s*var\(--dur-press\);/);
  });

  it('turns off the iOS tap highlight globally', () => {
    expect(css).toMatch(/html \{[^}]*-webkit-tap-highlight-color:\s*transparent/);
  });

  it('slashed tabs use it', () => {
    render(<SlashedTabs ariaLabel="View" value="a" onChange={vi.fn()} options={[{ value: 'a', label: 'Tasks' }, { value: 'b', label: 'Recap' }]} />);
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('pressable');
  });

  it('the sheet ×, drawer lines and the dock chip use it', () => {
    expect(readFileSync('src/components/sheet/SheetShell.tsx', 'utf8')).toMatch(/className="pressable -mr-2\.5/);
    expect(readFileSync('src/components/MobileNavChrome.tsx', 'utf8')).toMatch(/'pressable flex min-h-12/);
    expect(readFileSync('src/components/TodaySwitcherDock.tsx', 'utf8')).toMatch(/'pressable glass-capsule/);
  });
});
