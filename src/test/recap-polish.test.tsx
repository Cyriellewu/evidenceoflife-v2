import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));
vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} />,
}));

import { RecapMiniRun, RecapPhotoCollage, StreamNode } from '@/components/views/today/RecapScrapbook';
import { RecapSticker, STICKER_SIZE_CARD, STICKER_SIZE_MINI } from '@/components/views/today/RecapSticker';
import { placeCaptionFor } from '@/components/views/today/keepsakePostmark';
import { LifeReplay } from '@/components/views/today/TodayRecapParts';
import { buildLocalLifeReplay, buildReplayEvents, replayStoryMatchesLang } from '@/components/views/today/todayHelpers';

const read = (path: string) => readFileSync(path, 'utf8');
const px = (el: HTMLElement) => parseInt(el.style.width, 10);

describe('stickers read as stickers (bigger)', () => {
  it('the card sticker is 38px, the mini-card one 32px, the default is the card size', () => {
    expect(STICKER_SIZE_CARD).toBeGreaterThanOrEqual(36);
    expect(STICKER_SIZE_CARD).toBeLessThanOrEqual(40);
    const { unmount } = render(<StreamNode entryId="a" color="#c33" sticker="coffee" timeStr="09:00"><p>Latte</p></StreamNode>);
    expect(px(screen.getByTestId('recap-sticker'))).toBe(STICKER_SIZE_CARD);
    unmount();
    render(<RecapMiniRun entries={[{ id: 'm1', sticker: 'meal', color: '#c33', title: 'Lunch', time: '12:00', label: '12:00 Lunch' }]} onOpen={() => {}} />);
    expect(px(screen.getByTestId('recap-sticker'))).toBe(STICKER_SIZE_MINI);
    expect(STICKER_SIZE_MINI).toBeGreaterThan(24);
  });

  it('RecapSticker defaults to the card size', () => {
    render(<RecapSticker kind="work" color="#36c" seed="x" />);
    expect(px(screen.getByTestId('recap-sticker'))).toBe(STICKER_SIZE_CARD);
  });
});

describe('no AI sparkle on the Recap / Today / day page', () => {
  it('the Life replay header wears a hand-drawn pencil, not the sparkle emoji', () => {
    render(
      <LifeReplay
        items={[8, 10, 17].map(h => ({ type: 'todo', time: new Date(2026, 3, 8, h), data: { title: `Thing ${h}` } }))}
        lang="en" dateKey="2026-04-08" localOnly className=""
      />,
    );
    expect(screen.getByTestId('replay-doodle')).toBeInTheDocument();
    // The old header rendered the ✨ doodle: one filled four-point path.
    expect(document.body.innerHTML).not.toContain('M10.4 5c.8 4');
  });

  it.each([
    'src/components/views/today/TodayRecapParts.tsx',
    'src/components/views/today/RecapScrapbook.tsx',
    'src/components/views/TodayView.tsx',
    'src/components/Calendar/MonthDayPage.tsx',
    'src/components/composer/Composer.tsx',
    'src/pages/Landing.tsx',
    'src/hooks/useMoments.ts',
  ])('%s has no sparkle glyph or Sparkles icon', (file) => {
    const src = read(file);
    expect(src).not.toMatch(/✨|✦|\bSparkles\b/);
  });
});

describe('the day is dated once', () => {
  it('TodayView has no date ring beside "Your day": the hero carries the date', () => {
    const src = read('src/components/views/TodayView.tsx');
    expect(src).not.toMatch(/RecapStamp/);
  });
});

describe('polaroid captions', () => {
  const photos = ['u/p0.jpg', 'u/p1.jpg', 'u/p2.jpg'];

  it('writes the caption under the first print, in the caption script', () => {
    render(<RecapPhotoCollage photos={photos.slice(0, 2)} alt="Walk" caption="Butler Library" />);
    const cap = screen.getByTestId('photo-caption');
    expect(cap).toHaveTextContent('Butler Library');
    expect(cap.className).toContain('font-caption');
    expect(cap.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getAllByTestId('photo-thumb')[0]).toContainElement(cap);
    expect(screen.getAllByTestId('photo-caption')).toHaveLength(1);
  });

  it('has no caption without text, and none on a keepsake sticker', () => {
    const { rerender } = render(<RecapPhotoCollage photos={photos.slice(0, 1)} alt="Walk" />);
    expect(screen.queryByTestId('photo-caption')).toBeNull();
    rerender(<RecapPhotoCollage photos={photos.slice(0, 1)} alt="Walk" caption="  " />);
    expect(screen.queryByTestId('photo-caption')).toBeNull();
    rerender(<RecapPhotoCollage photos={photos.slice(0, 1)} alt="Walk" kind="sticker" caption="Butler Library" />);
    expect(screen.queryByTestId('photo-caption')).toBeNull();
  });

  it('captions are the named place only', () => {
    expect(placeCaptionFor({ name: 'Joe Coffee' }, 'en')).toBe('Joe Coffee');
    expect(placeCaptionFor({ name: '   ' }, 'en')).toBeUndefined();
    expect(placeCaptionFor(null, 'zh')).toBeUndefined();
  });

  it('loads one decorative font the way the others load, with display=swap', () => {
    const html = read('index.html');
    const link = html.match(/fonts\.googleapis\.com\/css2\?[^"]+/)![0];
    expect(link).toContain('family=Caveat');
    expect(link).toContain('display=swap');
    expect(read('tailwind.config.ts')).toMatch(/caption: \['Caveat'/);
    // The wordmark font is untouched.
    expect(link).toContain('family=Nanum+Pen+Script');
  });
});

describe('the daily summary is one language', () => {
  const at = (h: number) => new Date(2026, 3, 8, h);
  const untitled = [8, 10, 17].map(h => ({ type: 'moment', time: at(h), endTime: new Date(2026, 3, 8, h, 30), data: { text: '', emoji: null } }));
  const typed = ['Coffee with Sam', 'Gym session', 'Read a chapter', 'Call mum'].map((title, i) => ({ time: `0${i + 8}:10`, title, duration: '20m' }));
  const typedZh = ['早上去公园散步', '在图书馆看了两章书', '和朋友吃午饭', '下午写作业'].map((title, i) => ({ time: `0${i + 8}:10`, title, duration: '20m' }));
  const quoted = /「[^」]*」/g;

  it('an untitled moment gets a stand-in in the STORY language, not the UI language', () => {
    expect(buildReplayEvents(untitled, 'zh').map(e => e.title)).toEqual(['记录', '记录', '记录']);
    expect(buildReplayEvents(untitled, 'en').map(e => e.title)).toEqual(['Moment', 'Moment', 'Moment']);
  });

  it('a zh app tells the story in Chinese: no English template or stand-in words, no language toggle', () => {
    render(<LifeReplay items={untitled} lang="zh" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.queryByTestId('life-replay-translate')).toBeNull();
    expect(screen.queryByText('EN')).toBeNull();
    const text = screen.getByTestId('life-replay-story').textContent!;
    expect(text).toMatch(/记录|瞬间/);
    expect(text.replace(quoted, '')).not.toMatch(/[A-Za-z]/);
    expect(text).not.toContain('Moment');
    expect(screen.getByTestId('life-replay-date')).toHaveTextContent('4月8日');
  });

  it('an en app tells the story in English: no Chinese stand-in, no 中文 toggle', () => {
    render(<LifeReplay items={untitled} lang="en" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.queryByTestId('life-replay-translate')).toBeNull();
    expect(screen.queryByText('中文')).toBeNull();
    const text = screen.getByTestId('life-replay-story').textContent!;
    expect(text).not.toMatch(/[㐀-鿿]/);
    expect(screen.getByTestId('life-replay-date')).toHaveTextContent('Apr 8');
  });

  it('switching the app language retells the story in the new language', () => {
    const { rerender } = render(<LifeReplay items={untitled} lang="en" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.getByTestId('life-replay-story').textContent).not.toMatch(/[㐀-鿿]/);
    rerender(<LifeReplay items={untitled} lang="zh" dateKey="2026-04-08" localOnly className="" />);
    expect(screen.getByTestId('life-replay-story').textContent!.replace(quoted, '')).not.toMatch(/[A-Za-z]/);
  });

  it('zh output has no Latin: English titles are counted, never quoted', () => {
    const story = buildLocalLifeReplay(typed, 'zh')!;
    expect(story).not.toMatch(/[A-Za-z]/);
    expect(story).not.toContain('Coffee with Sam');
  });

  it('en output has no CJK: Chinese titles are counted, never quoted', () => {
    const story = buildLocalLifeReplay(typedZh, 'en')!;
    expect(story).not.toMatch(/[㐀-鿿]/);
    expect(story).toMatch(/4 moments today/);
  });

  it('the Life Replay is a sticky note: tilted, taped (not a photo washi), with a date stamp', () => {
    render(<LifeReplay items={untitled} lang="en" dateKey="2026-12-15" localOnly className="" />);
    const tape = screen.getByTestId('life-replay-tape');
    expect(tape).toBeInTheDocument();
    expect(screen.queryByTestId('recap-washi')).toBeNull();
    const note = tape.parentElement!;
    expect(note.className).toContain('-rotate-1');
    expect(note.className).toContain('motion-reduce:rotate-0');
    expect(note.className).toContain('note-tone');
    expect(screen.getByTestId('life-replay-story').className).toContain('font-handwriting');
    const stamp = screen.getByTestId('life-replay-date');
    expect(stamp).toHaveTextContent('Dec 15');
    expect(stamp.parentElement!.lastElementChild).toBe(stamp);
  });

  it('desktop side column: written on the page, not a boxed note (no tape, tilt, fill or date stamp)', () => {
    render(<LifeReplay items={untitled} lang="en" dateKey="2026-12-15" localOnly className="" variant="plain" />);
    const section = screen.getByTestId('life-replay');
    expect(section.className).not.toMatch(/note-tone|rotate|rounded|bg-|shadow|border/);
    expect(screen.queryByTestId('life-replay-tape')).toBeNull();
    expect(screen.queryByTestId('life-replay-date')).toBeNull();
    // One soft section heading, the same h3 + text-headline as Revisit and On this day.
    const heading = within(section).getByRole('heading', { level: 3 });
    expect(heading).toHaveTextContent(/Life Replay|recap.lifeReplay/);
    expect(heading.className).toContain('text-headline');
    expect(screen.getByTestId('life-replay-story').className).toContain('font-handwriting');
  });

  it('judges a service story by its language', () => {
    expect(replayStoryMatchesLang('清晨从一场运动开始，忙碌但充实的一天。', 'zh')).toBe(true);
    expect(replayStoryMatchesLang('A quiet morning, then deep work, then a long walk.', 'zh')).toBe(false);
    expect(replayStoryMatchesLang('A quiet morning, then deep work, then a long walk.', 'en')).toBe(true);
    expect(replayStoryMatchesLang('清晨从一场运动开始，然后整理cheatsheet。', 'en')).toBe(false);
    expect(replayStoryMatchesLang('A quiet day with 咖啡 and a long walk home.', 'en')).toBe(true);
  });

  it('a service story in the wrong language gives way to the one-language template', async () => {
    invoke.mockReset();
    invoke.mockResolvedValueOnce({ data: { story: 'A quiet day of work and a long walk, mixed in 英文 and 中文 and more words.' }, error: null });
    render(<LifeReplay items={['Morning reset', 'Deep work', 'Walk'].map((title, i) => ({ type: 'todo', time: at(8 + i * 2), data: { title } }))} lang="zh" dateKey="2026-04-08" className="" />);
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(invoke.mock.calls[0][1].body.lang).toBe('zh');
    expect(await screen.findByText(/今天记下了3个瞬间/)).toBeInTheDocument();
  });
});

describe('Fill in between entries', () => {
  it('is visible on touch screens and to keyboard focus, not only on hover', () => {
    const src = read('src/components/views/TodayView.tsx');
    const button = /data-testid="recap-fill-in"\s+className="([^"]+)"/.exec(src);
    expect(button).not.toBeNull();
    expect(button![1]).toContain('[@media(hover:none)]:opacity-100');
    expect(button![1]).toContain('focus-visible:opacity-100');
  });
});
