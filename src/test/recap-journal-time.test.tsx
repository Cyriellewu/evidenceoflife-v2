import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { StreamNode, RecapMiniRun } from '@/components/views/today/RecapScrapbook';

// Owner (2026-12-17): on the phone Recap, the time and the words sit ABOVE the
// prints when they are stacked; beside a print the time goes on its own line
// above the words. No time column anywhere on the phone page.

const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

function journalEntry(props: { media?: boolean; mediaStack?: boolean; status?: boolean }) {
  render(
    <StreamNode
      journal
      entryId="m-1"
      timeStr="09:10"
      color="hsl(var(--primary))"
      sticker="star"
      headerExtra={props.status ? <span data-testid="recap-todo-status">done</span> : undefined}
      media={props.media ? <div data-testid="the-photos">photos</div> : undefined}
      mediaStack={props.mediaStack}
    >
      <p data-recap-title>Long walk along the river</p>
    </StreamNode>,
  );
  return screen.getByTestId('recap-entry');
}

describe('phone Recap (layout C): the time sits above the words, never in a column', () => {
  it('stacked prints: time, then words, then the prints', () => {
    const entry = journalEntry({ media: true, mediaStack: true });
    const time = within(entry).getByTestId('recap-time');
    const title = within(entry).getByText('Long walk along the river');
    const print = within(entry).getByTestId('recap-print');
    expect(follows(time, title)).toBe(true);
    expect(follows(title, print)).toBe(true);
    expect(entry.firstElementChild).toBe(within(entry).getByTestId('recap-words'));
  });

  it('print beside the words: the print stays beside, the time is a line above the words in the same column', () => {
    const entry = journalEntry({ media: true });
    expect(entry.className).not.toContain('flex-col');
    const words = within(entry).getByTestId('recap-words');
    const row = within(words).getByTestId('recap-time-row');
    expect(row).toContainElement(within(entry).getByTestId('recap-time'));
    // The words column stacks its children: the time row, then the words.
    expect(words.className).toContain('flex-col');
    expect(words.firstElementChild).toBe(row);
    expect(follows(row, within(words).getByText('Long walk along the river'))).toBe(true);
  });

  it('no print: time (and the done mark) on a line above the words, no margin grid column', () => {
    const entry = journalEntry({ status: true });
    expect(entry).toHaveAttribute('data-layout', 'margin');
    expect(entry.innerHTML).not.toMatch(/grid-cols-\[/);
    const words = within(entry).getByTestId('recap-words');
    const row = within(words).getByTestId('recap-time-row');
    expect(row).toContainElement(within(entry).getByTestId('recap-time'));
    expect(row).toContainElement(within(entry).getByTestId('recap-todo-status'));
    expect(follows(row, within(words).getByText('Long walk along the river'))).toBe(true);
    expect(within(words).getByTestId('recap-margin-rule')).toBeInTheDocument();
  });

  it('small entries in a journal run write their time above the title too', () => {
    render(<RecapMiniRun journal onOpen={() => {}} entries={[{ id: 'a', sticker: 'star', color: 'hsl(var(--primary))', title: 'Call home', time: '18:05', label: '18:05 Call home' }]} />);
    const words = screen.getByTestId('recap-words');
    expect(words).toContainElement(screen.getByTestId('recap-time'));
    expect(follows(screen.getByTestId('recap-time'), screen.getByText('Call home'))).toBe(true);
    expect(screen.getByTestId('recap-entry').innerHTML).not.toMatch(/grid-cols-\[/);
  });
});
