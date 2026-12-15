import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RecapSticker } from '@/components/views/today/RecapSticker';

// The catch-all sticker used to be a four-point sparkle, which reads as an "AI"
// icon. It is a hand-drawn daisy now, and the ticket has no sparkle either.
describe('RecapSticker catch-all', () => {
  it('draws a five-petal daisy, not a sparkle', () => {
    const { container } = render(<RecapSticker kind="star" color="#5C66BE" seed="m1" />);
    const html = container.innerHTML;
    expect(html).not.toContain('M12 3.4C12.9 7');
    expect(container.querySelectorAll('path[d*="A3.3 2.3"]').length).toBe(10); // 5 rim + 5 painted
  });

  it('the event ticket has no sparkle', () => {
    const { container } = render(<RecapSticker kind="event" color="#5C66BE" seed="m2" />);
    expect(container.innerHTML).not.toContain('M8.8 9.2C9.1 10.6');
  });
});
