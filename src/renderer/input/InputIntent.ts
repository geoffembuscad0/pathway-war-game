/**
 * InputIntent.ts
 *
 * The shared vocabulary of the input layer.
 *
 * Keyboard, mouse, touch gestures and on-screen HUD buttons all produce the
 * same InputIntent values. Game code only ever reacts to intents, so it never
 * needs to know which device the player is using, and every device can do
 * everything the others can.
 *
 *   keyboard / mouse / touch / HUD button  ->  InputIntent  ->  game
 *
 * Coordinates are in CSS pixels relative to the top-left corner of the canvas.
 * Converting a screen point to a board tile is the camera's job, not ours.
 */

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Where a tap came from. Touch has no hover, so it needs a preview-then-confirm flow. */
export type InputSource = 'mouse' | 'touch';

export type InputIntent =
  // --- Pointing at the board ------------------------------------------------
  /** Mouse (or pen) moved over the board without any button pressed. */
  | { type: 'hover'; x: number; y: number }
  /** A click or a tap: select, preview or confirm whatever is at this point. */
  | { type: 'tap'; x: number; y: number; source: InputSource }
  /** Long-press on touch: show details for the unit or tile at this point. */
  | { type: 'inspect'; x: number; y: number }

  // --- Keyboard cursor ------------------------------------------------------
  /** Move the tile cursor by one tile. */
  | { type: 'moveCursor'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }
  /** Confirm at the keyboard cursor (same meaning as a tap at the cursor tile). */
  | { type: 'confirm' }

  // --- Commands (also available as HUD buttons) -----------------------------
  /** Deselect or back out of the current step. */
  | { type: 'cancel' }
  /** Select the next (1) or previous (-1) unit that can still act. */
  | { type: 'cycleUnit'; direction: 1 | -1 }
  /** Select the player's Nth unit. `index` is zero-based. */
  | { type: 'selectUnit'; index: number }
  | { type: 'overwatch' }
  | { type: 'endTurn' }

  // --- Camera ---------------------------------------------------------------
  /** Slide the board on screen by (dx, dy) pixels, exactly like dragging it. */
  | { type: 'panBy'; dx: number; dy: number }
  /** Multiply the zoom by `factor` around a screen point (default: view centre). */
  | { type: 'zoomBy'; factor: number; at?: ScreenPoint }
  | { type: 'resetCamera' };

export type IntentType = InputIntent['type'];

/**
 * Intents that still work while input is locked (for example during the CPU's
 * turn): looking around and reading information, but never giving orders.
 */
export const ALWAYS_ALLOWED_INTENTS: ReadonlySet<IntentType> = new Set<IntentType>([
  'hover',
  'inspect',
  'panBy',
  'zoomBy',
  'resetCamera',
]);