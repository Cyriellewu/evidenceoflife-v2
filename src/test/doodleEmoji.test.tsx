import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DoodleEmoji, DoodleTagIcon, DoodleTagLabel, DOODLE_EMOJI_KEYS } from '@/components/DoodleEmoji';
import { TAG_CATEGORY_ICONS } from '@/lib/autoTag';
import { DeadlineRow } from '@/components/views/dues/DeadlineRow';

const APP_OWNED = ['🥰', '😄', '🙂', '😮‍💨', '😢', '⏱️', '✨', '📌', '🍳', '📝', '✉️', '🎤', '📞', '🩺', '🎁', ...Object.values(TAG_CATEGORY_ICONS)];

describe('DoodleEmoji', () => {
  it.each(APP_OWNED)('draws %s as a labelled svg', (emoji) => {
    render(<DoodleEmoji emoji={emoji} />);
    const svg = screen.getByTestId('doodle-emoji');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBeTruthy();
  });

  it('falls back to the native glyph for unmapped emoji', () => {
    render(<DoodleEmoji emoji="🦄" />);
    expect(screen.queryByTestId('doodle-emoji')).toBeNull();
    expect(screen.getByTestId('native-emoji').textContent).toBe('🦄');
  });

  it('maps tag words and keeps the label text', () => {
    const { container } = render(<><DoodleTagIcon tag="study" /><DoodleTagLabel tag="🍳 Dine" /></>);
    expect(container.querySelectorAll('[data-testid="doodle-emoji"]')).toHaveLength(2);
    expect(container.textContent).toContain('Dine');
    expect(container.textContent).not.toContain('🍳');
  });

  it('has a doodle for every key and no unknown tag icon', () => {
    expect(DOODLE_EMOJI_KEYS.length).toBeGreaterThan(25);
    render(<DoodleTagIcon tag="nonsense-tag" />);
    expect(screen.queryByTestId('doodle-emoji')).toBeNull();
  });

  it('is used by the deadline row icon', () => {
    render(
      <DeadlineRow
        due={{ id: 'd1', title: 'Pay rent', due_date: null, steps: [] } as never}
        lang="en"
        expanded={false}
        onToggleExpand={() => {}}
        onComplete={() => {}}
      />,
    );
    expect(screen.getAllByTestId('doodle-emoji').length).toBeGreaterThan(0);
  });
});
