import { computeLayout } from './layout';
import { paperRisoTemplate } from './templates/paperRiso';
import type { PostcardDeps, PostcardInput, PostcardTemplate } from './types';

/**
 * Draw one postcard onto a context (the context is injected, so the unit tests
 * use a recording stub). Draws only from the input: no network, no storage.
 */
export function renderPostcard(
  ctx: CanvasRenderingContext2D,
  input: PostcardInput,
  deps: PostcardDeps,
  template: PostcardTemplate = paperRisoTemplate,
) {
  const layout = computeLayout(undefined, undefined, { calm: input.isCutout, photoFraction: template.photoFraction });
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  template.draw(ctx, layout, input, deps);
  ctx.restore();
}
