/**
 * TurnManager.ts
 *
 * The single door through which a game changes. The player and the CPU both
 * send Actions to applyAction, which answers four questions:
 *
 *   1. Is this action allowed right now?          -> turn and winner checks
 *   2. What does it do?                           -> move, shoot, overwatch
 *   3. Whose phase is it next?                    -> endTurn
 *   4. Has somebody won?                          -> checkVictory
 *
 * See documentation.md, "Actions and rules".
 *
 * applyAction never modifies the state it is given. It returns a new state plus
 * the events the renderer should play, in order. An illegal action returns the
 * original state, no events and an `error` message.
 */

import { ACTION_COST } from './Balance';
import { performShot } from './Combat';
import { getUnit, opponentOf, requireUnit, statsOf, unitsOf, updateUnit } from './GameState';
import { TERRAIN, tileAt } from './Grid';
import { checkPath } from './Pathfinding';
import type { Action, ActionResult, GameEvent, GameState, Pos, Side, Unit } from './types';
import { canSee } from './Visibility';

export function applyAction(state: Readonly<GameState>, action: Action): ActionResult {
  if (state.winner) return rejected(state, 'The game is already over');

  if (action.type === 'endTurn') {
    if (action.side !== state.activeSide) return rejected(state, `It is not the ${action.side} phase`);
    return endTurn(state);
  }

  const unit = getUnit(state, action.unitId);
  if (!unit) return rejected(state, `Unit "${action.unitId}" does not exist`);
  if (unit.side !== state.activeSide) return rejected(state, `It is not the ${unit.side} phase`);

  switch (action.type) {
    case 'move':
      return move(state, unit, action.path);
    case 'shoot':
      return shoot(state, unit, action.targetId);
    case 'overwatch':
      return setOverwatch(state, unit);
  }
}

// ---------------------------------------------------------------------------
// Move (with overwatch reactions)
// ---------------------------------------------------------------------------

/**
 * Walks the path one tile at a time. After each step, every enemy on overwatch
 * that can see the mover takes its reaction shot. The mover pays only for the
 * tiles actually entered, and stops if it dies.
 *
 * The `moved` event is split around shots, so the renderer can animate
 * "walk, get shot at, keep walking".
 */
function move(state: Readonly<GameState>, mover: Unit, path: Pos[]): ActionResult {
  const problem = checkPath(state, mover.id, path);
  if (problem) return rejected(state, problem);

  let next: GameState = state;
  const events: GameEvent[] = [];
  let segment: Pos[] = []; // tiles walked since the last `moved` event

  const flushSegment = (): void => {
    if (segment.length === 0) return;
    events.push({ type: 'moved', unitId: mover.id, path: segment });
    segment = [];
  };

  for (const step of path) {
    const cost = TERRAIN[tileAt(next.tiles, step)].moveCost;
    next = updateUnit(next, mover.id, {
      pos: { ...step },
      ap: requireUnit(next, mover.id).ap - cost,
    });
    segment.push({ ...step });

    // Watchers fire in unit order. Each one is spent after its shot.
    for (const watcher of watchersOf(next, mover.side, step)) {
      flushSegment();
      const shot = performShot(next, watcher.id, mover.id, true);
      next = shot.state;
      events.push(...shot.events);
      if (!getUnit(next, mover.id)) return checkVictory(next, events);
    }
  }

  flushSegment();
  return { state: next, events };
}

/** Enemies of `side` that are on overwatch and can see `pos`. */
function watchersOf(state: Readonly<GameState>, side: Side, pos: Pos): Unit[] {
  return unitsOf(state, opponentOf(side)).filter(
    (unit) => unit.overwatch && canSee(state, unit.pos, pos, statsOf(unit).sightRange)
  );
}

// ---------------------------------------------------------------------------
// Shoot and overwatch
// ---------------------------------------------------------------------------

/** Combat.ts validates and resolves the shot; we only check for a winner. */
function shoot(state: Readonly<GameState>, attacker: Unit, targetId: string): ActionResult {
  const result = performShot(state, attacker.id, targetId);
  if (result.error) return result;
  return checkVictory(result.state, result.events);
}

/** Spends the rest of the unit's turn to watch for moving enemies. */
function setOverwatch(state: Readonly<GameState>, unit: Unit): ActionResult {
  if (unit.ap < ACTION_COST.overwatch) return rejected(state, 'Not enough AP for overwatch');

  return {
    state: updateUnit(state, unit.id, { ap: 0, overwatch: true }),
    events: [{ type: 'overwatchSet', unitId: unit.id }],
  };
}

// ---------------------------------------------------------------------------
// Phases and victory
// ---------------------------------------------------------------------------

/**
 * Passes play to the other side and readies its units. The side that just
 * finished keeps its overwatch, so it can react during the coming phase.
 * The turn number goes up each time play returns to the player.
 */
function endTurn(state: Readonly<GameState>): ActionResult {
  const side = opponentOf(state.activeSide);
  const turn = side === 'player' ? state.turn + 1 : state.turn;

  let next: GameState = { ...state, activeSide: side, turn };
  for (const unit of unitsOf(next, side)) {
    next = updateUnit(next, unit.id, { ap: unit.maxAp, overwatch: false });
  }

  return { state: next, events: [{ type: 'turnChanged', side, turn }] };
}

/** A side with no units left has lost. */
function checkVictory(state: GameState, events: GameEvent[]): ActionResult {
  const loser = (['player', 'cpu'] as const).find((side) => unitsOf(state, side).length === 0);
  if (!loser) return { state, events };

  const winner = opponentOf(loser);
  return {
    state: { ...state, winner },
    events: [...events, { type: 'gameOver', winner }],
  };
}

function rejected(state: Readonly<GameState>, error: string): ActionResult {
  return { state: state as GameState, events: [], error };
}