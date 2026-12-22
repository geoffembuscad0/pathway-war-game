/**
 * KeyBindings.ts
 *
 * The one place that says which key does what. It is plain data and pure
 * functions with no DOM access, so it is trivial to test and to change.
 *
 * The game is laid out like a handheld console: a D-pad, four face buttons and
 * Start / Select. The keyboard, the on-screen controller and the key-press
 * highlight on that controller all read the table below, so they cannot drift.
 *
 * Keys are matched by `event.code` (the physical key position), not by the
 * character typed. That keeps WASD working on AZERTY, Dvorak and other layouts.
 *
 *   D-pad       W A S D, or the arrow keys     move the tile cursor
 *   A  (right)  L, Enter or Space              act at the cursor: select, move or shoot
 *   B  (bottom) K or Esc                       back: cancel or deselect
 *   X  (top)    I or O                         overwatch
 *   Y  (left)   J or E                         next unit (Q for the previous one)
 *   Start       T                              end turn
 *   Select      R or 0                         reset the camera
 *
 *   1 - 9       select unit by number
 *   + / -       zoom in / out
 *
 * The camera follows the cursor, so there are no pan keys. Dragging still pans.
 */

import type { InputIntent } from './InputIntent';

/** How much one key press zooms. Zooming out is the exact inverse of zooming in. */
export const KEY_ZOOM_FACTOR = 1.25;

export type PadButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'start' | 'select';

export interface PadBinding {
  /** What pressing the button does. The on-screen button and the key send the same thing. */
  intent: InputIntent;
  /** Every key that presses it (`event.code`). */
  codes: readonly string[];
  /** The key shown on the on-screen button on desktop. */
  label: string;
}

export const PAD_BINDINGS: Readonly<Record<PadButton, PadBinding>> = {
  up: { intent: { type: 'moveCursor', dx: 0, dy: -1 }, codes: ['KeyW', 'ArrowUp'], label: 'W' },
  down: { intent: { type: 'moveCursor', dx: 0, dy: 1 }, codes: ['KeyS', 'ArrowDown'], label: 'S' },
  left: { intent: { type: 'moveCursor', dx: -1, dy: 0 }, codes: ['KeyA', 'ArrowLeft'], label: 'A' },
  right: { intent: { type: 'moveCursor', dx: 1, dy: 0 }, codes: ['KeyD', 'ArrowRight'], label: 'D' },
  a: { intent: { type: 'confirm' }, codes: ['KeyL', 'Enter', 'NumpadEnter', 'Space'], label: 'L' },
  b: { intent: { type: 'cancel' }, codes: ['KeyK', 'Escape'], label: 'K' },
  x: { intent: { type: 'overwatch' }, codes: ['KeyI', 'KeyO'], label: 'I' },
  y: { intent: { type: 'cycleUnit', direction: 1 }, codes: ['KeyJ', 'KeyE'], label: 'J' },
  start: { intent: { type: 'endTurn' }, codes: ['KeyT'], label: 'T' },
  select: { intent: { type: 'resetCamera' }, codes: ['KeyR', 'Digit0', 'Numpad0'], label: 'R' },
};

const BUTTON_FOR_CODE = new Map<string, PadButton>(
  (Object.keys(PAD_BINDINGS) as PadButton[]).flatMap((button) =>
    PAD_BINDINGS[button].codes.map((code): [string, PadButton] => [code, button])
  )
);

/** Which pad button a key presses, or null. Used to light up the on-screen button. */
export function padButtonForCode(code: string): PadButton | null {
  return BUTTON_FOR_CODE.get(code) ?? null;
}

const NUMBERED_UNIT_KEY = /^(?:Digit|Numpad)([1-9])$/;

export function mapKeyToIntent(code: string): InputIntent | null {
  const unitKey = NUMBERED_UNIT_KEY.exec(code);
  if (unitKey) return { type: 'selectUnit', index: Number(unitKey[1]) - 1 };

  const button = BUTTON_FOR_CODE.get(code);
  if (button) return { ...PAD_BINDINGS[button].intent };

  switch (code) {
    case 'KeyQ':
      return { type: 'cycleUnit', direction: -1 };
    case 'Equal':
    case 'NumpadAdd':
      return { type: 'zoomBy', factor: KEY_ZOOM_FACTOR };
    case 'Minus':
    case 'NumpadSubtract':
      return { type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR };
    default:
      return null;
  }
}

/**
 * Whether holding the key should keep firing the intent. Cursor movement and
 * zoom feel right when held; one-shot commands (especially End Turn) must not repeat.
 */
export function isRepeatable(intent: InputIntent): boolean {
  return intent.type === 'moveCursor' || intent.type === 'panBy' || intent.type === 'zoomBy';
}