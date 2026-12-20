import { describe, expect, it } from 'vitest';
import {
  TOUCH_DRAG_HOLD_MS,
  TOUCH_DRAG_SLOP_PX,
  TOUCH_MENU_HOLD_MS,
  DRAG_EDGE_MAX_STEP,
  DRAG_EDGE_PX,
  dropTargetFromElements,
  edgeScrollStep,
  touchDragPhase,
} from '@/lib/touchTaskDrag';

function dom(html: string) {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

describe('touchDragPhase', () => {
  it('treats a move before the hold as a scroll', () => {
    expect(touchDragPhase(100, TOUCH_DRAG_SLOP_PX + 1, false)).toBe('cancelled');
  });
  it('waits while the finger rests, then arms', () => {
    expect(touchDragPhase(100, 2, false)).toBe('pending');
    expect(touchDragPhase(TOUCH_DRAG_HOLD_MS, 2, false)).toBe('armed');
  });
  it('lifts on the first move after the hold and stays dragging', () => {
    expect(touchDragPhase(TOUCH_DRAG_HOLD_MS + 50, TOUCH_DRAG_SLOP_PX + 1, false)).toBe('dragging');
    expect(touchDragPhase(10_000, 0, true)).toBe('dragging');
  });
  it('leaves the drag window open before the long-press task menu opens', () => {
    expect(TOUCH_DRAG_HOLD_MS).toBeLessThan(TOUCH_MENU_HOLD_MS);
  });
});

describe('dropTargetFromElements', () => {
  it('reads segment and index from a row wrapper', () => {
    const root = dom('<div data-drop-segment="afternoon"><div data-drop-index="2"><span id="a"></span></div></div>');
    expect(dropTargetFromElements([root.querySelector('#a')!])).toEqual({ segment: 'afternoon', index: 2 });
  });
  it('lands at the end of a segment when over its header', () => {
    const root = dom('<div data-drop-segment="evening"><button id="h"></button></div>');
    expect(dropTargetFromElements([root.querySelector('#h')!])).toEqual({ segment: 'evening' });
  });
  it('supports the flat list, with and without an index', () => {
    const root = dom('<div data-drop-flat><div data-drop-index="1"><i id="r"></i></div><p id="gap"></p></div>');
    expect(dropTargetFromElements([root.querySelector('#r')!])).toEqual({ segment: undefined, index: 1 });
    expect(dropTargetFromElements([root.querySelector('#gap')!])).toEqual({});
  });
  it('looks through overlays to the list underneath, and returns null elsewhere', () => {
    const root = dom('<div id="overlay"></div><div data-drop-segment="morning"><b id="x"></b></div>');
    expect(dropTargetFromElements([root.querySelector('#overlay')!, root.querySelector('#x')!])).toEqual({ segment: 'morning' });
    expect(dropTargetFromElements([root.querySelector('#overlay')!])).toBeNull();
  });
});

describe('edgeScrollStep', () => {
  // A list visible from y=200 to y=800, as on a phone under the week strip.
  const top = 200;
  const bottom = 800;
  it('does not scroll in the middle of the list', () => {
    expect(edgeScrollStep(500, top, bottom)).toBe(0);
    expect(edgeScrollStep(top + DRAG_EDGE_PX + 1, top, bottom)).toBe(0);
  });
  it('scrolls up near the top and down near the bottom, faster closer to the edge', () => {
    const slowUp = edgeScrollStep(top + DRAG_EDGE_PX - 5, top, bottom);
    const fastUp = edgeScrollStep(top + 5, top, bottom);
    expect(slowUp).toBeLessThan(0);
    expect(fastUp).toBeLessThan(slowUp);
    expect(edgeScrollStep(bottom - 5, top, bottom)).toBeGreaterThan(0);
  });
  it('scrolls at full speed past the edge (finger over the header or the dock)', () => {
    expect(edgeScrollStep(50, top, bottom)).toBe(-DRAG_EDGE_MAX_STEP);
    expect(edgeScrollStep(900, top, bottom)).toBe(DRAG_EDGE_MAX_STEP);
  });
  it('keeps a middle band on a short list', () => {
    expect(edgeScrollStep(250, 200, 300)).toBe(0);
    expect(edgeScrollStep(205, 200, 300)).toBeLessThan(0);
  });
});
