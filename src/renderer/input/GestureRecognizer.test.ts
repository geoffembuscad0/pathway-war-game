import { beforeEach, describe, expect, it } from 'vitest';
import { GESTURE, GestureRecognizer } from './GestureRecognizer';
import type { PointerKind, PointerSample } from './GestureRecognizer';

/** Short helper to build a pointer sample. Defaults to a left-button touch. */
function p(
  id: number,
  x: number,
  y: number,
  time: number,
  kind: PointerKind = 'touch',
  button = 0
): PointerSample {
  return { id, kind, x, y, time, button };
}

describe('mouse', () => {
  let rec: GestureRecognizer;
  beforeEach(() => {
    rec = new GestureRecognizer();
  });

  it('reports hover when moving with no button down', () => {
    expect(rec.pointerMove(p(1, 5, 6, 0, 'mouse'))).toEqual([{ type: 'hover', x: 5, y: 6 }]);
  });

  it('left click is a tap with source mouse', () => {
    expect(rec.pointerDown(p(1, 100, 100, 0, 'mouse', 0))).toEqual([]);
    expect(rec.pointerUp(p(1, 100, 100, 50, 'mouse', 0))).toEqual([
      { type: 'tap', x: 100, y: 100, source: 'mouse' },
    ]);
    expect(rec.isIdle).toBe(true);
  });

  it('right click cancels', () => {
    rec.pointerDown(p(1, 100, 100, 0, 'mouse', 2));
    expect(rec.pointerUp(p(1, 100, 100, 50, 'mouse', 2))).toEqual([{ type: 'cancel' }]);
  });

  it('middle click does nothing', () => {
    rec.pointerDown(p(1, 100, 100, 0, 'mouse', 1));
    expect(rec.pointerUp(p(1, 100, 100, 50, 'mouse', 1))).toEqual([]);
  });

  it('dragging pans and does not produce a tap on release', () => {
    rec.pointerDown(p(1, 100, 100, 0, 'mouse', 0));
    expect(rec.pointerMove(p(1, 150, 100, 10, 'mouse'))).toEqual([{ type: 'panBy', dx: 50, dy: 0 }]);
    expect(rec.pointerUp(p(1, 150, 100, 20, 'mouse', 0))).toEqual([]);
  });

  it('never fires a long-press', () => {
    rec.pointerDown(p(1, 100, 100, 0, 'mouse', 0));
    expect(rec.update(GESTURE.longPressMs + 1000)).toEqual([]);
  });

  it('wheel zooms in on scroll up and out on scroll down, around the pointer', () => {
    const zoomIn = rec.wheel({ x: 40, y: 50, deltaY: -100, deltaMode: 0, ctrlKey: false });
    const zoomOut = rec.wheel({ x: 40, y: 50, deltaY: 100, deltaMode: 0, ctrlKey: false });

    expect(zoomIn[0]).toMatchObject({ type: 'zoomBy', at: { x: 40, y: 50 } });
    expect(zoomIn[0].type === 'zoomBy' && zoomIn[0].factor).toBeGreaterThan(1);
    expect(zoomOut[0].type === 'zoomBy' && zoomOut[0].factor).toBeLessThan(1);
  });

  it('clamps a single huge wheel event', () => {
    const [intent] = rec.wheel({ x: 0, y: 0, deltaY: -100000, deltaMode: 0, ctrlKey: false });
    expect(intent.type === 'zoomBy' && intent.factor).toBe(GESTURE.wheelFactorMax);
  });
});

describe('one-finger touch', () => {
  let rec: GestureRecognizer;
  beforeEach(() => {
    rec = new GestureRecognizer();
  });

  it('a quick touch is a tap with source touch', () => {
    rec.pointerDown(p(1, 80, 90, 0));
    expect(rec.pointerUp(p(1, 80, 90, 120))).toEqual([{ type: 'tap', x: 80, y: 90, source: 'touch' }]);
  });

  it('small finger wobble still counts as a tap', () => {
    rec.pointerDown(p(1, 80, 90, 0));
    expect(rec.pointerMove(p(1, 84, 93, 30))).toEqual([]);
    expect(rec.pointerUp(p(1, 84, 93, 100))).toEqual([{ type: 'tap', x: 80, y: 90, source: 'touch' }]);
  });

  it('dragging pans smoothly from the start point and does not tap on release', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    expect(rec.pointerMove(p(1, 103, 100, 10))).toEqual([]); // under the threshold
    expect(rec.pointerMove(p(1, 130, 110, 20))).toEqual([{ type: 'panBy', dx: 30, dy: 10 }]);
    expect(rec.pointerMove(p(1, 140, 110, 30))).toEqual([{ type: 'panBy', dx: 10, dy: 0 }]);
    expect(rec.pointerUp(p(1, 140, 110, 40))).toEqual([]);
  });

  it('holding still fires inspect once, and the release is not a tap', () => {
    rec.pointerDown(p(1, 60, 70, 0));
    expect(rec.update(GESTURE.longPressMs - 1)).toEqual([]);
    expect(rec.update(GESTURE.longPressMs + 100)).toEqual([{ type: 'inspect', x: 60, y: 70 }]);
    expect(rec.update(GESTURE.longPressMs + 200)).toEqual([]); // fires only once
    expect(rec.pointerUp(p(1, 60, 70, 900))).toEqual([]);
  });

  it('moving cancels the long-press', () => {
    rec.pointerDown(p(1, 60, 70, 0));
    rec.pointerMove(p(1, 100, 70, 100)); // starts panning
    expect(rec.update(GESTURE.longPressMs + 100)).toEqual([]);
  });

  it('touch move with no finger down produces nothing (no hover on touch)', () => {
    expect(rec.pointerMove(p(1, 10, 10, 0))).toEqual([]);
  });
});

describe('two-finger touch', () => {
  let rec: GestureRecognizer;
  beforeEach(() => {
    rec = new GestureRecognizer();
  });

  it('spreading the fingers zooms in around their midpoint and pans with it', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerDown(p(2, 200, 100, 5));

    const intents = rec.pointerMove(p(2, 300, 100, 20));

    expect(intents).toContainEqual({ type: 'zoomBy', factor: 2, at: { x: 200, y: 100 } });
    expect(intents).toContainEqual({ type: 'panBy', dx: 50, dy: 0 });
  });

  it('pinching in zooms out', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerDown(p(2, 300, 100, 5));

    const [zoom] = rec.pointerMove(p(2, 200, 100, 20));

    expect(zoom.type === 'zoomBy' && zoom.factor).toBeCloseTo(0.5);
  });

  it('a quick, still two-finger touch cancels (once, when the last finger lifts)', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerDown(p(2, 200, 100, 10));

    expect(rec.pointerUp(p(1, 100, 100, 100))).toEqual([]);
    expect(rec.pointerUp(p(2, 200, 100, 110))).toEqual([{ type: 'cancel' }]);
    expect(rec.isIdle).toBe(true);
  });

  it('a slow two-finger touch does not cancel', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerDown(p(2, 200, 100, 10));

    rec.pointerUp(p(1, 100, 100, 1000));
    expect(rec.pointerUp(p(2, 200, 100, 1010))).toEqual([]);
  });

  it('after a pinch, lifting fingers produces no tap or cancel and the leftover finger is inert', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerDown(p(2, 200, 100, 5));
    rec.pointerMove(p(2, 300, 100, 20)); // a real pinch

    expect(rec.pointerUp(p(1, 100, 100, 40))).toEqual([]);
    expect(rec.pointerMove(p(2, 320, 100, 50))).toEqual([]); // no pan from the lone finger
    expect(rec.pointerUp(p(2, 320, 100, 60))).toEqual([]);
    expect(rec.isIdle).toBe(true);
  });

  it('a pointer cancel clears state without emitting anything', () => {
    rec.pointerDown(p(1, 100, 100, 0));
    rec.pointerCancel(1);
    expect(rec.isIdle).toBe(true);
    expect(rec.pointerUp(p(1, 100, 100, 50))).toEqual([]);
  });
});