/**
 * KeyBindings.ts
 *
 * The one place that says which key does what. It is plain data and pure
 * functions with no DOM access, so it is trivial to test and to change.
 *
 * The on-screen controller has a D-pad and four action buttons laid out like
 * the keys that press them: I J K L on a keyboard is an upside-down T, and so
 * is the action cluster. The keyboard, the on-screen controller and the
 * key-press highlight on that controller all read the table below, so they
 * cannot drift apart.
 *
 * Keys are matched by `event.code` (the physical key position), not by the
 * character typed. That keeps WASD working on AZERTY, Dvorak and other layouts.
 *
 *   D-pad        W A S D, or the arrow keys     move the tile cursor
 *
 *                      WATCH (I)
 *             NEXT (J)  BACK (K)  ACT (L)
 *
 *   ACT   L, Enter or Space   act at the cursor: select, move or shoot
 *   BACK  K or Esc            cancel or deselect
 *   WATCH I or O              overwatch
 *   NEXT  J or E              next unit (Q for the previous one)
 *
 *   END TURN  T               end your turn
 *   VIEW      R or 0          reset the camera
 *
 *   1 - 9       select unit by number
 *   + / -       zoom in / out
 *
 * The camera follows the cursor, so there are no pan keys. Dragging still pans.
 */

import type { InputIntent } from './InputIntent';

/** How much one key press zooms. Zooming out is the exact inverse of zooming in. */
export const KEY_ZOOM_FACTOR = 1.25;

export type PadButton =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'act'
  | 'back'
  | 'watch'
  | 'next'
  | 'endTurn'
  | 'view';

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
  act: { intent: { type: 'confirm' }, codes: ['KeyL', 'Enter', 'NumpadEnter', 'Space'], label: 'L' },
  back: { intent: { type: 'cancel' }, codes: ['KeyK', 'Escape'], label: 'K' },
  watch: { intent: { type: 'overwatch' }, codes: ['KeyI', 'KeyO'], label: 'I' },
  next: { intent: { type: 'cycleUnit', direction: 1 }, codes: ['KeyJ', 'KeyE'], label: 'J' },
  endTurn: { intent: { type: 'endTurn' }, codes: ['KeyT'], label: 'T' },
  view: { intent: { type: 'resetCamera' }, codes: ['KeyR', 'Digit0', 'Numpad0'], label: 'R' },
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