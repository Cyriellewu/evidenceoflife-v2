import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SheetShell } from '@/components/sheet/SheetShell';
import { EventDetailPopup } from '@/components/Calendar/EventDetailPopup';
import { isPillCovered } from '@/lib/timerPillCover';

// pm audit #37: one sheet. Title left + borderless × right, content, optional
// footer; Esc closes; the floating timer pill steps aside while it is open.
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });

describe('SheetShell', () => {
  afterEach(() => setWidth(1024));

  for (const [where, width] of [['desktop dialog', 1280], ['phone drawer', 390]] as const) {
    it(`${where}: one header (title + ×), content, footer; × and Esc close`, () => {
      setWidth(width);
      const onOpenChange = vi.fn();
      render(
        <SheetShell open onOpenChange={onOpenChange} title="Wed, Apr 8" testId="shell" footer={<button type="button">Save</button>}>
          <p>Body</p>
        </SheetShell>,
      );
      const dialog = screen.getByRole('dialog', { name: 'Wed, Apr 8' });
      expect(dialog).toHaveAttribute('data-state', 'open');
      expect(screen.getByTestId('sheet-shell-header')).toHaveTextContent('Wed, Apr 8');
      expect(screen.getByRole('heading', { name: 'Wed, Apr 8' })).toHaveClass('text-headline');
      expect(screen.getByTestId('sheet-shell-body')).toHaveTextContent('Body');
      expect(screen.getByTestId('sheet-shell-footer')).toHaveTextContent('Save');
      // No fixed height: the sheet fits its content up to a cap.
      expect(dialog.className).not.toMatch(/\bh-\[70vh\]/);
      expect(isPillCovered()).toBe(true);

      const close = screen.getByRole('button', { name: /^(Close|关闭)$/ });
      expect(close.className).not.toMatch(/\bborder\b/);
      fireEvent.click(close);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
      onOpenChange.mockClear();
      fireEvent.keyDown(dialog, { key: 'Escape' });
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });
  }

  it('the Calendar event card is the shared sheet: a real dialog the pill steps aside for', () => {
    const onClose = vi.fn();
    render(
      <EventDetailPopup
        event={{ id: 'e1', title: 'Morning reset', startHour: 6, startMinute: 45, durationMinutes: 20, type: 'todo' }}
        onClose={onClose}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Morning reset' })).toHaveAttribute('data-state', 'open');
    expect(screen.getByTestId('sheet-shell-header')).toHaveTextContent('Morning reset');
    expect(isPillCovered()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^(Close|关闭)$/ }));
    expect(onClose).toHaveBeenCalled();
  });
});
