import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});

import { CategoryDoodle, CATEGORY_DOODLE_KEYS } from '@/components/doodles/CategoryDoodle';
import { DoodleEmoji, DoodleTagLabel } from '@/components/DoodleEmoji';
import { MergedRecapSummary } from '@/components/views/today/TodayRecapParts';
import { LanguageProvider } from '@/hooks/useLanguage';
import { TAG_CATEGORY_ICONS } from '@/lib/autoTag';

afterEach(cleanup);

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const pathOf = (svg: Element) => svg.querySelector('path')!.getAttribute('d');

describe('CategoryDoodle', () => {
  it('covers exactly the ten classifier categories', () => {
    expect([...CATEGORY_DOODLE_KEYS].sort()).toEqual(Object.keys(TAG_CATEGORY_ICONS).sort());
  });

  it.each(CATEGORY_DOODLE_KEYS)('%s renders an svg doodle, not an emoji glyph', (category) => {
    const { container } = render(<CategoryDoodle category={category} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('data-category')).toBe(category);
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('stroke-linecap')).toBe('round');
    // Line doodle: nothing is filled, and the colour is inherited, never a hex.
    expect(svg.getAttribute('fill')).toBe('none');
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(pathOf(svg)).toBeTruthy();
    expect(EMOJI_RE.test(container.textContent ?? '')).toBe(false);
  });

  it('draws a different picture for each of the ten categories', () => {
    const paths = CATEGORY_DOODLE_KEYS.map((category) => {
      const { container, unmount } = render(<CategoryDoodle category={category} />);
      const d = pathOf(container.querySelector('svg')!);
      unmount();
      return d;
    });
    expect(new Set(paths).size).toBe(10);
  });

  it('is labelled as an image by default and hidden from assistive tech when decorative', () => {
    const { rerender } = render(<CategoryDoodle category="work" />);
    const svg = screen.getByRole('img', { name: 'Work' });
    expect(svg.getAttribute('aria-hidden')).toBeNull();
    rerender(<CategoryDoodle category="work" decorative />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('sizes from the prop, or falls back to the 1.1em emoji box', () => {
    const { container, rerender } = render(<CategoryDoodle category="study" size={11} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('11');
    expect(svg.getAttribute('height')).toBe('11');
    rerender(<CategoryDoodle category="study" />);
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('h-[1.1em]');
  });

  it('normalises case and whitespace', () => {
    const { container } = render(<CategoryDoodle category="  Finance " />);
    expect(container.querySelector('svg')!.getAttribute('data-category')).toBe('finance');
  });

  it.each([undefined, null, '', 'dine', 'not-a-category'])('falls back to a generic doodle for %s', (category) => {
    const { container } = render(<CategoryDoodle category={category} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('data-category')).toBe('fallback');
    expect(pathOf(svg)).toBeTruthy();
    expect(CATEGORY_DOODLE_KEYS.map((c) => {
      const r = render(<CategoryDoodle category={c} />);
      const d = pathOf(r.container.querySelector('svg')!);
      r.unmount();
      return d;
    })).not.toContain(pathOf(svg));
  });
});

describe('category emoji are drawn by CategoryDoodle', () => {
  it.each(Object.entries(TAG_CATEGORY_ICONS))('%s: DoodleEmoji(%s) renders the category doodle', (category, emoji) => {
    const { container } = render(<DoodleEmoji emoji={emoji} />);
    const svg = container.querySelector('svg[data-category]')!;
    expect(svg.getAttribute('data-category')).toBe(category);
    expect(svg.getAttribute('data-testid')).toBe('doodle-emoji');
    expect(container.textContent).toBe('');
  });

  it('tag chips for a category word show the category doodle plus the label', () => {
    const { container } = render(<><DoodleTagLabel tag="study" /><DoodleTagLabel tag="💼 Work" /></>);
    expect(container.querySelector('svg[data-category="study"]')).toBeTruthy();
    expect(container.querySelector('svg[data-category="work"]')).toBeTruthy();
    expect(container.textContent).toContain('Work');
    expect(EMOJI_RE.test(container.textContent ?? '')).toBe(false);
  });
});

describe('Recap surface', () => {
  it('a merged Recap row shows the category doodle for its icon, not the emoji', () => {
    render(
      <LanguageProvider>
        <MergedRecapSummary
          title="Read chapter 3"
          icon={TAG_CATEGORY_ICONS.study}
          start={new Date('2026-06-10T09:00:00')}
          end={new Date('2026-06-10T10:00:00')}
          count={2}
          seconds={3600}
          tags={['study']}
          notes={[]}
          photos={[]}
          expanded={false}
          onToggle={() => {}}
        />
      </LanguageProvider>,
    );
    const row = screen.getByTestId('recap-merged-row');
    // One in the title, one in the tag chip below it.
    expect(row.querySelectorAll('svg[data-category="study"]').length).toBe(2);
    expect(within(row).queryByText(/📚/)).toBeNull();
    expect(row.textContent).not.toMatch(/📚/u);
  });
});
