# Journal style guide (owner's taste, collected)

This file records the owner's visual preferences, the reference material they shared, and the designs they rejected. Read it before any visual work on Recap, notes, the map, stickers, postmarks or the postcard/poster templates. Append to it whenever the owner shares new references or rejects a design. Do not let material they send get lost in chat.

Ready-to-use image prompts (rewritten in our own words) are in [journal-prompts.md](journal-prompts.md).

## What the owner likes

- A quiet, restrained magazine or independent-press feel with lots of white space. Not commercial and not glossy.
- Real photographs paired with a hand-made touch: naive hand-drawn lines, small doodles, paper texture, torn edges, stamps, washi tape and die-cut stickers.
- Few colours, all taken from the photo and desaturated. As a rule, 1 colour plus 2 neutrals.
- "A small subject surrounded by a lot of white space."
- One language per surface. Never mix zh and en in one sentence or label (e.g. no "地点 · PLACE").
- Free or near-free over paid APIs. Prefer client-side drawing to generative models.

## What the owner rejected ("太 AI")

- Four-point sparkle or star glyphs (✨). Replaced with a daisy or doodles.
- Generic card kits, gradients and glossy shadows. The first food-wheel design was rejected for this.
- Tiny content stranded in an empty page. The first postmark album put one small ring in the top-left corner.
- Shopping stickers on Deep or Admin work items. Stickers must follow the work type.
- Mixed-language daily summaries.
- A Notes icon that looked like a map or a book. Notes is now a spiral notepad.
- Globe replay that turned into a square map or clipped the sphere.

## Journal layout principles (from the owner's tutorials)

- Set the frame before the content: choose the main colour, then the title, text and decoration zones, then add material.
- Three-colour rule: at most 3 main colours per page.
- Keep at least 1/3 of the page empty.
- Every page has one visual centre: a large photo, a key line or a title.
- Roughly 70% content, 20% images, 10% decoration.
- Vary the size of material and layer it front to back. Do not lay everything out flat.
- Desktop (wide):
  - two columns, with photos and stickers in the left 1/3 and text in the right 2/3; or
  - a diagonal, with the main material top-left, small accents bottom-right and text in the middle.
- Phone (narrow): stack top to bottom, with one visual centre on top, content zones below, and stamps or small stickers as the final accents.
- The point of a journal is to record life. Decoration always yields to content.

## Photo-to-poster templates (planned)

All templates are drawn client-side on canvas from data the page already has: the photo, the keepsake cut-out, the title, the place and the date. They use no model and no new Supabase query. Text comes only from real moment data, in the UI language, and is never invented.

| Template | Gist | Status |
|---|---|---|
| Postcard | Top ~55% photo, torn fibrous edge, ivory margin with a typewriter label, small riso/silkscreen subject below (posterised cut-out, 2–4 colours), worn blue-black postmark on the seam, place and date footer | in progress |
| Enamel badge | Cut-out simplified into flat enamel colours with a gold outline and fake bevel, on a dark linen panel taken from the photo, under the original photo | next |
| Abstract memory panel | Photo above a flat ivory panel; 3–6 soft colour masses, a horizon line and figure dots taken from the photo's layout; one serif title | later (the abstraction will be rough without a model) |
| Geometric window poster | Strict 50/50; the subject crosses one pale geometric band | later |
| Small-subject cover | Strict 50/50; a tiny hand-painted subject (10–20% of the lower half) on rough paper | later |

Cut-out rule (owner request): if the cut-out covers almost the whole frame, or only scattered fragments (typical of landscapes), keep the original photo and do not make it a sticker.

## Sources and licences

We borrow ideas, never text. Write our own prompts, code and copy.

- `iiArius/liminal-editorial-posters`: no licence file, so all rights are reserved by default. Ideas only.
- `Zeejay0/gathered-scenes-zine-skill`: Personal Non-Commercial License. It forbids bundling it into any app or monetised product. Never copy its files or text into this repo.
- Xiaohongshu prompt posts (@Vaeen Ai Design postcard, @顾翠西 enamel badge, AM.老师 photo-abstract-editorial, the small-subject cover prompt): no stated licence. Ideas only.
