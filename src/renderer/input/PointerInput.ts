/**
 * PointerInput.ts
 *
 * Connects real browser pointer events (mouse, touch, pen) to the pure
 * GestureRecognizer. It does three jobs and nothing else:
 *
 *   1. Switch off the browser's own touch behaviour on the canvas (page scroll,
 *      pinch-zoom, text selection, long-press menu) so our gestures get the events.
 *   2. Convert events into PointerSamples in canvas-relative CSS pixels.
 *   3. Run a short animation-frame loop while a finger is down, so the
 *      long-press can fire even if the finger does not move.
 *
 * Browser-only: create it from a client component, never during server rendering.
 */

import { GestureRecognizer } from './GestureRecognizer';
import type { PointerKind, PointerSample } from './GestureRecognizer';
import type { InputIntent } from './InputIntent';

export class PointerInput {
  private readonly recognizer = new GestureRecognizer();
  private frameHandle: number | null = null;

  constructor(
    private readonly element: HTMLElement,
    private readonly emit: (intent: InputIntent) => void
  ) {}

  attach(): void {
    const el = this.element;

    // Without this, the browser claims one- and two-finger gestures for scrolling and page zoom.
    el.style.touchAction = 'none';
    el.style.userSelect = 'none';
    el.style.setProperty('-webkit-user-select', 'none');
    el.style.setProperty('-webkit-touch-callout', 'none');
    el.style.setProperty('-webkit-tap-highlight-color', 'transparent');

    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
  }

  detach(): void {
    const el = this.element;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);

    if (this.frameHandle !== null) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
  }

  // --- Event handlers -------------------------------------------------------

  private readonly onPointerDown = (event: PointerEvent): void => {
    // Keep receiving move/up events even if the pointer leaves the canvas mid-drag.
    try {
      this.element.setPointerCapture(event.pointerId);
    } catch {
      // Some browsers refuse capture for synthetic events; gestures still work without it.
    }
    this.emitAll(this.recognizer.pointerDown(this.toSample(event)));
    this.startUpdateLoop();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.emitAll(this.recognizer.pointerMove(this.toSample(event)));
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    this.emitAll(this.recognizer.pointerUp(this.toSample(event)));
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.recognizer.pointerCancel(event.pointerId);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault(); // stop the page from scrolling or zooming
    const { x, y } = this.toLocal(event);
    this.emitAll(
      this.recognizer.wheel({
        x,
        y,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        ctrlKey: event.ctrlKey,
      })
    );
  };

  /** Right-click is a game command (cancel), so suppress the browser menu. */
  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  // --- Helpers --------------------------------------------------------------

  private toSample(event: PointerEvent): PointerSample {
    const { x, y } = this.toLocal(event);
    return {
      id: event.pointerId,
      kind: toPointerKind(event.pointerType),
      x,
      y,
      time: event.timeStamp,
      button: event.button,
    };
  }

  /** Canvas-relative CSS pixels. Works with Pixi's `autoDensity: true`. */
  private toLocal(event: MouseEvent): { x: number; y: number } {
    const rect = this.element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private emitAll(intents: InputIntent[]): void {
    for (const intent of intents) this.emit(intent);
  }

  /** Ticks only while something is pressed, then stops itself. */
  private startUpdateLoop(): void {
    if (this.frameHandle !== null) return;

    const tick = (now: number): void => {
      this.emitAll(this.recognizer.update(now));
      this.frameHandle = this.recognizer.isIdle ? null : requestAnimationFrame(tick);
    };
    this.frameHandle = requestAnimationFrame(tick);
  }
}

function toPointerKind(pointerType: string): PointerKind {
  return pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse';
}