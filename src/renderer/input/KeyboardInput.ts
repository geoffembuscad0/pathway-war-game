/**
 * KeyboardInput.ts
 *
 * Listens for key presses and turns them into InputIntents using KeyBindings.
 * Browser-only: create it from a client component, never during server rendering.
 */

import type { InputIntent } from './InputIntent';
import { isRepeatable, mapKeyToIntent } from './KeyBindings';

export class KeyboardInput {
  constructor(private readonly emit: (intent: InputIntent) => void) {}

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Leave browser and OS shortcuts (Ctrl+R, Cmd+W, Alt+Left, ...) alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Never steal keys while the player is typing in a form field.
    if (isTextEntry(event.target)) return;

    // A dialog (Settings) owns the keyboard while it is open: Esc must close it, not cancel a unit.
    if (isInsideDialog(event.target)) return;

    const intent = mapKeyToIntent(event.code);
    if (!intent) return;

    // A focused HUD button already reacts to Enter and Space by itself.
    // Handling them here too would trigger the action twice.
    const isActivationKey = event.code === 'Enter' || event.code === 'Space';
    if (isActivationKey && isInteractiveControl(event.target)) return;

    // We handle this key, so stop the page from scrolling or beeping.
    event.preventDefault();

    // Holding a key down fires repeats; only movement and camera keys should use them.
    if (event.repeat && !isRepeatable(intent)) return;

    this.emit(intent);
  };
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function isInsideDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog') !== null;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('button, a[href], [role="button"]') !== null;
}