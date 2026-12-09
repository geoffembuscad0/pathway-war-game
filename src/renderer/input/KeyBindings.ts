/**
 * KeyBindings.ts
 *
 * The one place that says which key does what. It is a pure function with no
 * DOM access, so it is trivial to test and to change.
 *
 * Keys are matched by `event.code` (the physical key position), not by the
 * character typed. That keeps WASD working on AZERTY, Dvorak and other layouts.
 *
 *   Arrow keys      move the tile cursor
 *   Enter / Space   confirm at the cursor
 *   Esc             cancel / deselect
 *   Q / E           previous / next unit
 *   1 - 9           select unit by number
 *   O               overwatch
 *   T               end turn
 *   W A S D         pan the camera
 *   + / -           zoom in / out
 *   0               reset the camera
 */

import type { InputIntent } from './InputIntent';

/** How far one key press pans the camera, in pixels. */
export const KEY_PAN_STEP_PX = 48;

/** How much one key press zooms. Zooming out is the exact inverse of zooming in. */
export const KEY_ZOOM_FACTOR = 1.25;

const NUMBERED_UNIT_KEY = /^(?:Digit|Numpad)([1-9])$/;

export function mapKeyToIntent(code: string): InputIntent | null {
  const unitKey = NUMBERED_UNIT_KEY.exec(code);
  if (unitKey) return { type: 'selectUnit', index: Number(unitKey[1]) - 1 };

  switch (code) {
    // Tile cursor
    case 'ArrowUp':
      return { type: 'moveCursor', dx: 0, dy: -1 };
    case 'ArrowDown':
      return { type: 'moveCursor', dx: 0, dy: 1 };
    case 'ArrowLeft':
      return { type: 'moveCursor', dx: -1, dy: 0 };
    case 'ArrowRight':
      return { type: 'moveCursor', dx: 1, dy: 0 };

    // Commands
    case 'Enter':
    case 'NumpadEnter':
    case 'Space':
      return { type: 'confirm' };
    case 'Escape':
      return { type: 'cancel' };
    case 'KeyQ':
      return { type: 'cycleUnit', direction: -1 };
    case 'KeyE':
      return { type: 'cycleUnit', direction: 1 };
    case 'KeyO':
      return { type: 'overwatch' };
    case 'KeyT':
      return { type: 'endTurn' };

    // Camera. panBy moves the BOARD, so pressing W (look up) slides the board down.
    case 'KeyW':
      return { type: 'panBy', dx: 0, dy: KEY_PAN_STEP_PX };
    case 'KeyS':
      return { type: 'panBy', dx: 0, dy: -KEY_PAN_STEP_PX };
    case 'KeyA':
      return { type: 'panBy', dx: KEY_PAN_STEP_PX, dy: 0 };
    case 'KeyD':
      return { type: 'panBy', dx: -KEY_PAN_STEP_PX, dy: 0 };
    case 'Equal':
    case 'NumpadAdd':
      return { type: 'zoomBy', factor: KEY_ZOOM_FACTOR };
    case 'Minus':
    case 'NumpadSubtract':
      return { type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR };
    case 'Digit0':
    case 'Numpad0':
      return { type: 'resetCamera' };

    default:
      return null;
  }
}

/**
 * Whether holding the key should keep firing the intent. Movement and camera
 * feel right when held; one-shot commands (especially End Turn) must not repeat.
 */
export function isRepeatable(intent: InputIntent): boolean {
  return intent.type === 'moveCursor' || intent.type === 'panBy' || intent.type === 'zoomBy';
}