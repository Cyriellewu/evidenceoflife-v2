import { describe, expect, it } from 'vitest';
import {
  RECURRING_HOLD_MS,
  TOUCH_DRAG_HOLD_MS,
  TOUCH_DRAG_SLOP_PX,
  TOUCH_RECURRING_HOLD_MS,
  dropTargetFromElements,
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
  it('leaves the drag window open before the touch long-press repeat toggle fires', () => {
    expect(TOUCH_DRAG_HOLD_MS).toBeLessThan(TOUCH_RECURRING_HOLD_MS);
    expect(TOUCH_RECURRING_HOLD_MS).toBeGreaterThan(RECURRING_HOLD_MS);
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
