import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KeepsakePostmark, RecapPhotoCollage } from '@/components/views/today/RecapScrapbook';
import { PostmarkStamp } from '@/components/views/PostmarkAlbumView';

describe('place names on postmarks and captions are never cut short', () => {
  it('the round Recap postmark writes New York whole, without a clamp', () => {
    render(<KeepsakePostmark place="New York" date="Apr 8" />);
    const mark = screen.getByTestId('keepsake-postmark');
    expect(mark).toHaveTextContent('New York');
    expect(mark.innerHTML).not.toMatch(/line-clamp|truncate|…/);
  });

  it('the round Recap postmark puts the city on its own line', () => {
    render(<KeepsakePostmark place="Joe Coffee, New York" date="Apr 8" />);
    expect(screen.getAllByTestId('postmark-place-line').map((el) => el.textContent)).toEqual(['Joe Coffee', 'New York']);
  });

  it('the album stamp curves the place along the top and the city along the bottom', () => {
    const { container } = render(<PostmarkStamp place="Columbia University, New York" date="Apr 8" tilt={0} />);
    const arcs = Array.from(container.querySelectorAll('textPath')).map((t) => t.textContent);
    expect(arcs).toEqual(['Columbia University', 'New York']);
  });

  it('the album stamp writes New York whole on one arc', () => {
    const { container } = render(<PostmarkStamp place="New York" date="Apr 8" tilt={0} />);
    expect(Array.from(container.querySelectorAll('textPath')).map((t) => t.textContent)).toEqual(['New York']);
  });

  it('the polaroid caption wraps a long place to the city instead of truncating it', () => {
    render(<RecapPhotoCollage photos={['u/a.jpg', 'u/b.jpg']} alt="Walk" caption="Columbia University, New York" />);
    const cap = screen.getByTestId('photo-caption');
    expect(cap.className).not.toMatch(/truncate|line-clamp/);
    expect(cap).toHaveTextContent('Columbia University');
    expect(cap).toHaveTextContent('New York');
    expect(cap.textContent).not.toContain('…');
  });
});

describe('the Recap place line under an entry', () => {
  it('wraps a long place instead of truncating it', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/views/TodayView.tsx', 'utf8');
    const chip = src.slice(src.indexOf('data-testid="recap-place-chip"'), src.indexOf('</PlaceChipPicker>', src.indexOf('data-testid="recap-place-chip"')));
    expect(chip).not.toMatch(/\btruncate\b/);
  });
});
