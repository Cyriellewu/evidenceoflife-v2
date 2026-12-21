import { describe, expect, it, vi } from 'vitest';
// No LanguageProvider here: render in English, as the assertions expect.
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
import { act, fireEvent, render, screen } from '@testing-library/react';
import { WeekDateBar, weekSwipeDirection } from '@/components/WeekDateBar';

describe('weekSwipeDirection', () => {
  it('maps left swipe to next week and right swipe to previous', () => {
    expect(weekSwipeDirection(-80, 5)).toBe('next');
    expect(weekSwipeDirection(80, -5)).toBe('prev');
  });
  it('ignores short or mostly vertical drags', () => {
    expect(weekSwipeDirection(-20, 0)).toBeNull();
    expect(weekSwipeDirection(-60, 70)).toBeNull();
  });
});

describe('WeekDateBar on touch', () => {
  it('swiping the strip changes the visible week', () => {
    vi.useFakeTimers();
    const selected = new Date(2026, 3, 8); // Wed 8 Apr 2026
    render(<WeekDateBar selectedDate={selected} onDateSelect={() => {}} />);
    const strip = screen.getByTestId('week-date-strip');
    expect(strip.textContent).toContain('8');
    expect(strip.textContent).not.toContain('15');
    fireEvent.touchStart(strip, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(strip, { changedTouches: [{ clientX: 180, clientY: 104 }] });
    act(() => { vi.advanceTimersByTime(400); });
    expect(strip.textContent).toContain('15');
    vi.useRealTimers();
  });

  it('keeps the arrow buttons desktop-only', () => {
    render(<WeekDateBar selectedDate={new Date(2026, 3, 8)} onDateSelect={() => {}} />);
    expect(screen.getByLabelText('Previous week').className).toMatch(/\bhidden\b.*\bsm:flex\b/);
    expect(screen.getByLabelText('Next week').className).toMatch(/\bhidden\b.*\bsm:flex\b/);
  });
});
