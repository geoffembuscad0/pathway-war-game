/**
 * GestureRecognizer.ts
 *
 * Turns raw pointer samples (mouse, touch, pen) into InputIntents:
 * taps, long-presses, drag-panning, pinch-zooming and two-finger taps.
 *
 * It is deliberately PURE: it never touches the DOM or a timer. Callers feed it
 * plain objects with explicit timestamps and receive intents back. That is what
 * makes the tricky multi-touch logic testable in Node without a browser.
 * PointerInput.ts is the thin layer that connects it to real DOM events.
 *
 * Gesture summary
 *   Mouse   click = tap | right-click = cancel | drag = pan | wheel = zoom | move = hover
 *   Touch   tap = tap | long-press = inspect | one-finger drag = pan
 *           two-finger drag = pan | pinch = zoom | two-finger tap = cancel
 */

import type { InputIntent, InputSource, ScreenPoint } from './InputIntent';

/** Gesture tuning. Adjust here if the controls feel too twitchy or too sluggish. */
export const GESTURE = {
  /** A press that wanders less than this still counts as a tap (fingers jitter). */
  tapMaxMovePx: 10,
  /** Holding still this long on touch triggers "inspect". */
  longPressMs: 500,
  /** Two fingers down and up within this time, without moving, count as a cancel. */
  twoFingerTapMaxMs: 300,
  /** Mouse wheel zoom speed. */
  wheelSensitivity: 0.0015,
  /** Trackpad pinch arrives as ctrl+wheel and needs a stronger response. */
  pinchWheelSensitivity: 0.01,
  /** Limits for a single wheel event, so one wild scroll cannot fling the zoom. */
  wheelFactorMin: 0.5,
  wheelFactorMax: 2,
} as const;

export type PointerKind = 'mouse' | 'touch' | 'pen';

export interface PointerSample {
  /** Unique per finger or device (PointerEvent.pointerId). */
  id: number;
  kind: PointerKind;
  /** Position in CSS pixels relative to the canvas. */
  x: number;
  y: number;
  /** Milliseconds, any consistent clock (PointerEvent.timeStamp works). */
  time: number;
  /** Which button went down (0 left, 1 middle, 2 right). Only read on pointer down. */
  button: number;
}

export interface WheelSample {
  x: number;
  y: number;
  deltaY: number;
  /** WheelEvent.deltaMode: 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  ctrlKey: boolean;
}

interface TrackedPointer {
  kind: PointerKind;
  button: number;
  startX: number;
  startY: number;
  startTime: number;
  x: number;
  y: number;
  /** Where we last reported a pan from, so each pan intent is a small delta. */
  lastX: number;
  lastY: number;
}

interface MultiTouchState {
  startTime: number;
  /** Total finger movement so far. Decides whether this was a tap or a pinch/pan. */
  travel: number;
  moved: boolean;
  lastDistance: number;
  lastMidpoint: ScreenPoint;
}

/**
 * idle      nothing is pressed
 * single    one pointer is down and has not moved far yet (could still be a tap)
 * panning   one pointer is down and dragging
 * multi     two or more fingers are down (pinch / two-finger pan / two-finger tap)
 */
type Mode = 'idle' | 'single' | 'panning' | 'multi';

export class GestureRecognizer {
  private readonly pointers = new Map<number, TrackedPointer>();
  private mode: Mode = 'idle';
  private longPressFired = false;
  private multi: MultiTouchState | null = null;

  /** True when nothing is pressed, so callers can stop their update loop. */
  get isIdle(): boolean {
    return this.mode === 'idle';
  }

  pointerDown(sample: PointerSample): InputIntent[] {
    if (this.pointers.size === 0) this.reset();

    this.pointers.set(sample.id, {
      kind: sample.kind,
      button: sample.button,
      startX: sample.x,
      startY: sample.y,
      startTime: sample.time,
      x: sample.x,
      y: sample.y,
      lastX: sample.x,
      lastY: sample.y,
    });

    if (this.pointers.size === 1) {
      this.mode = 'single';
    } else if (this.pointers.size === 2 && this.firstTwoAreTouches()) {
      this.beginMultiTouch(sample.time);
    }
    return [];
  }

  pointerMove(sample: PointerSample): InputIntent[] {
    const pointer = this.pointers.get(sample.id);

    // A pointer we are not tracking is hovering (mouse or pen with no button down).
    if (!pointer) {
      return sample.kind === 'touch' ? [] : [{ type: 'hover', x: sample.x, y: sample.y }];
    }

    pointer.x = sample.x;
    pointer.y = sample.y;

    if (this.mode === 'multi') return this.updateMultiTouch();

    // Only the first pointer drives a one-finger pan; extra pointers are ignored.
    if (this.primaryId() !== sample.id) return [];

    if (this.mode === 'single') {
      const moved = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
      if (moved <= GESTURE.tapMaxMovePx) return [];
      this.mode = 'panning'; // crossed the threshold: this is a drag, not a tap
    }

    if (this.mode === 'panning') {
      const intent: InputIntent = {
        type: 'panBy',
        dx: pointer.x - pointer.lastX,
        dy: pointer.y - pointer.lastY,
      };
      pointer.lastX = pointer.x;
      pointer.lastY = pointer.y;
      return [intent];
    }
    return [];
  }

  pointerUp(sample: PointerSample): InputIntent[] {
    const pointer = this.pointers.get(sample.id);
    if (!pointer) return [];

    const wasPrimary = this.primaryId() === sample.id;
    this.pointers.delete(sample.id);

    let intents: InputIntent[] = [];
    if (this.mode === 'multi') {
      intents = this.finishMultiTouchPointer(sample.time);
    } else if (this.mode === 'single' && wasPrimary) {
      intents = this.finishClick(pointer);
    }

    if (this.pointers.size === 0) this.reset();
    return intents;
  }

  /** The browser took the pointer away (incoming call, palm rejection, ...). Emits nothing. */
  pointerCancel(id: number): void {
    this.pointers.delete(id);
    if (this.pointers.size === 0) this.reset();
    else if (this.mode === 'multi') this.rebaseMultiTouch();
  }

  wheel(sample: WheelSample): InputIntent[] {
    const pixels =
      sample.deltaMode === 1 ? sample.deltaY * 16 : sample.deltaMode === 2 ? sample.deltaY * 100 : sample.deltaY;
    const sensitivity = sample.ctrlKey ? GESTURE.pinchWheelSensitivity : GESTURE.wheelSensitivity;
    const factor = clamp(Math.exp(-pixels * sensitivity), GESTURE.wheelFactorMin, GESTURE.wheelFactorMax);
    return [{ type: 'zoomBy', factor, at: { x: sample.x, y: sample.y } }];
  }

  /**
   * Call regularly while a pointer is down (an animation-frame loop works).
   * Detects the long-press, which is the only gesture that depends on time passing.
   */
  update(now: number): InputIntent[] {
    if (this.mode !== 'single' || this.longPressFired) return [];

    const pointer = this.primaryPointer();
    if (!pointer || pointer.kind !== 'touch') return [];
    if (now - pointer.startTime < GESTURE.longPressMs) return [];

    this.longPressFired = true;
    return [{ type: 'inspect', x: pointer.startX, y: pointer.startY }];
  }

  // --- Single pointer -------------------------------------------------------

  /** Called when the only pointer lifts without having dragged. */
  private finishClick(pointer: TrackedPointer): InputIntent[] {
    if (this.longPressFired) return []; // the long-press already did its job
    if (pointer.button === 2) return [{ type: 'cancel' }]; // right-click

    if (pointer.button === 0) {
      const source: InputSource = pointer.kind === 'touch' ? 'touch' : 'mouse';
      // Use where the press started: that is where the player aimed.
      return [{ type: 'tap', x: pointer.startX, y: pointer.startY, source }];
    }
    return []; // middle-click does nothing
  }

  // --- Multi-touch ----------------------------------------------------------

  private beginMultiTouch(now: number): void {
    const pair = this.firstTwo();
    if (!pair) return;
    this.mode = 'multi';
    this.multi = {
      startTime: now,
      travel: 0,
      moved: false,
      lastDistance: distanceBetween(pair[0], pair[1]),
      lastMidpoint: midpointOf(pair[0], pair[1]),
    };
  }

  /** Re-measure after the set of fingers changed, so the zoom does not jump. */
  private rebaseMultiTouch(): void {
    const pair = this.firstTwo();
    if (!pair || !this.multi) return;
    this.multi.lastDistance = distanceBetween(pair[0], pair[1]);
    this.multi.lastMidpoint = midpointOf(pair[0], pair[1]);
  }

  private updateMultiTouch(): InputIntent[] {
    const pair = this.firstTwo();
    const state = this.multi;
    if (!pair || !state) return [];

    const distance = distanceBetween(pair[0], pair[1]);
    const midpoint = midpointOf(pair[0], pair[1]);
    const dx = midpoint.x - state.lastMidpoint.x;
    const dy = midpoint.y - state.lastMidpoint.y;
    const scale = state.lastDistance > 0 ? distance / state.lastDistance : 1;

    state.travel += Math.abs(distance - state.lastDistance) + Math.hypot(dx, dy);
    state.lastDistance = distance;
    state.lastMidpoint = midpoint;

    if (!state.moved && state.travel > GESTURE.tapMaxMovePx) state.moved = true;
    if (!state.moved) return []; // still wobbling: could yet be a two-finger tap

    const intents: InputIntent[] = [];
    if (Math.abs(scale - 1) > 0.001) intents.push({ type: 'zoomBy', factor: scale, at: midpoint });
    if (dx !== 0 || dy !== 0) intents.push({ type: 'panBy', dx, dy });
    return intents;
  }

  /** Called as each finger lifts during a multi-touch gesture. */
  private finishMultiTouchPointer(now: number): InputIntent[] {
    if (this.pointers.size >= 2) {
      this.rebaseMultiTouch(); // a third finger lifted; keep the pinch smooth
      return [];
    }
    if (this.pointers.size === 1) return []; // wait for the last finger

    // Every finger is up. Quick, still, two-finger touch = cancel.
    const state = this.multi;
    if (state && !state.moved && now - state.startTime <= GESTURE.twoFingerTapMaxMs) {
      return [{ type: 'cancel' }];
    }
    return [];
  }

  // --- Helpers --------------------------------------------------------------

  private firstTwo(): [TrackedPointer, TrackedPointer] | null {
    const all = [...this.pointers.values()];
    return all.length >= 2 ? [all[0], all[1]] : null;
  }

  private firstTwoAreTouches(): boolean {
    const pair = this.firstTwo();
    return pair !== null && pair[0].kind === 'touch' && pair[1].kind === 'touch';
  }

  private primaryId(): number | undefined {
    return this.pointers.keys().next().value;
  }

  private primaryPointer(): TrackedPointer | undefined {
    return this.pointers.values().next().value;
  }

  private reset(): void {
    this.mode = 'idle';
    this.longPressFired = false;
    this.multi = null;
  }
}

function distanceBetween(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpointOf(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}