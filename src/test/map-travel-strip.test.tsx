import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Map's own stamp-album link is covered in map-redesign.test.tsx.
describe('Map → travel stamp album', () => {
  it('Index opens the sheet on the Travel tab from the Map; the nav no longer opens Postmarks', () => {
    const index = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(index).toMatch(/onOpenPostmarks=\{\(\) => openPostmarks\('travel'\)\}/);
    expect(index).toMatch(/initialTab=\{postmarksTab\}/);
    expect(index).toMatch(/key=\{postmarksTab\}/);
    // keepsakes are opened from Profile's Collection only, never from the nav or the Map
    expect(index.match(/openPostmarks\('keepsakes'\)/g)).toHaveLength(1);
    expect(index).toMatch(/onFocusLocation=\{handleFocusLocationOnMap\}/);
  });
});
