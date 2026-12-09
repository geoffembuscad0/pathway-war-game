/**
 * InputManager.ts
 *
 * The single entry point to the input layer. Create one per game screen:
 *
 *   const input = new InputManager(app.canvas, (intent) => handle(intent));
 *   input.attach();
 *   ...
 *   input.destroy();            // on unmount
 *
 * It combines keyboard and pointer input and forwards every intent to one
 * callback. HUD buttons should call `input.dispatch(...)` with the same
 * intents (for example `{ type: 'endTurn' }`), so a button, a key press and a
 * gesture all travel the exact same path.
 */

import { ALWAYS_ALLOWED_INTENTS } from './InputIntent';
import type { InputIntent } from './InputIntent';
import { KeyboardInput } from './KeyboardInput';
import { PointerInput } from './PointerInput';

export class InputManager {
  private readonly keyboard: KeyboardInput;
  private readonly pointer: PointerInput;
  private locked = false;

  constructor(
    element: HTMLElement,
    private readonly onIntent: (intent: InputIntent) => void
  ) {
    const forward = (intent: InputIntent): void => this.dispatch(intent);
    this.keyboard = new KeyboardInput(forward);
    this.pointer = new PointerInput(element, forward);
  }

  attach(): void {
    this.keyboard.attach();
    this.pointer.attach();
  }

  destroy(): void {
    this.keyboard.detach();
    this.pointer.detach();
  }

  /**
   * Lock while the CPU is playing. Orders are ignored, but the player can
   * still look around (pan, zoom) and read information (hover, inspect).
   */
  setLocked(locked: boolean): void {
    this.locked = locked;
  }

  /** Send an intent through the same gate as keys and gestures. Safe to call from HUD buttons. */
  dispatch(intent: InputIntent): void {
    if (this.locked && !ALWAYS_ALLOWED_INTENTS.has(intent.type)) return;
    this.onIntent(intent);
  }
}