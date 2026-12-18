/**
 * helpers.ts
 *
 * Small tools shared by the CPU controllers.
 *
 * WorkingTurn plans a whole turn on a private copy of the state. Every action
 * goes through applyAction, the same door the real game uses, so a plan can
 * only ever contain legal actions, and its results (including the dice, which
 * are seeded) are exactly what will happen when the game replays it.
 *
 * That is not cheating: the CPU never looks at a roll BEFORE choosing. It
 * chooses from odds, applies the action, sees what happened, then chooses
 * again, just like a human who watches each shot land.
 */

import { applyAction } from '../TurnManager';
import { opponentOf, unitsOf } from '../GameState';
import { distance, neighbors4, posKey } from '../Grid';
import type { Action, GameState, Pos, Side } from '../types';

/** Chebyshev distance from `from` to the nearest enemy of `side`, or Infinity if none are left. */
export function nearestEnemyDistance(state: Readonly<GameState>, from: Pos, side: Side): number {
  let best = Infinity;
  for (const enemy of unitsOf(state, opponentOf(side))) {
    best = Math.min(best, distance(from, enemy.pos));
  }
  return best;
}

/**
 * Walking distance (in tiles, around walls, ignoring units) from every tile to the
 * nearest enemy of `side`. Keys are "x,y". Unlike Chebyshev distance this does not
 * mistake a wall for open ground, so a unit behind a wall knows it has to go around.
 */
export function enemyDistanceField(state: Readonly<GameState>, side: Side): Map<string, number> {
  const field = new Map<string, number>();
  const queue: Pos[] = [];
  for (const enemy of unitsOf(state, opponentOf(side))) {
    field.set(posKey(enemy.pos), 0);
    queue.push(enemy.pos);
  }
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const steps = field.get(posKey(current)) ?? 0;
    for (const next of neighbors4(state.tiles, current)) {
      if (field.has(posKey(next))) continue;
      field.set(posKey(next), steps + 1);
      queue.push(next);
    }
  }
  return field;
}

export class WorkingTurn {
  /** The state after every action planned so far. Never modified in place. */
  state: GameState;
  readonly actions: Action[] = [];

  constructor(
    start: Readonly<GameState>,
    readonly side: Side
  ) {
    this.state = start as GameState;
  }

  /** True once somebody has won; nothing more can be played. */
  get over(): boolean {
    return this.state.winner !== null;
  }

  /** Applies the action to the working copy. Returns false (and records nothing) if the engine refuses it. */
  try(action: Action): boolean {
    const result = applyAction(this.state, action);
    if (result.error) return false;
    this.state = result.state;
    this.actions.push(action);
    return true;
  }

  /** Ends the phase (unless the game is already over) and returns the finished plan. */
  finish(): Action[] {
    this.try({ type: 'endTurn', side: this.side });
    return this.actions;
  }
}