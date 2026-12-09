/**
 * GameState.ts
 *
 * The data foundation of the engine. This file answers three questions:
 *
 *   1. How is a new game created?            -> createInitialState
 *   2. How do I look things up in a state?   -> getUnit, unitAt, unitsOf, ...
 *   3. How do I change a state safely?       -> updateUnit, removeUnit, setRngSeed
 *
 * It deliberately contains NO game rules (movement, shooting, line of sight,
 * turn flow). Those live in their own modules and are built on top of these
 * helpers, so this file stays small and easy to read.
 *
 * IMMUTABILITY: a GameState is never modified in place. Every update helper
 * returns a NEW state and leaves the old one untouched. This makes undo,
 * replays, tests and CPU "what if" simulations straightforward.
 */

import { UNIT_STATS } from './Balance';
import { inBounds, parseMap, samePos } from './Grid';
import type { MapDefinition, Spawn } from './Grid';
import { skirmish01 } from './maps/skirmish01';
import type { GameState, Pos, Role, Side, TileType, Unit, UnitStats } from './types';

// ---------------------------------------------------------------------------
// 1. Creating a game
// ---------------------------------------------------------------------------

/**
 * Builds the starting state for a new match.
 *
 * @param seed    Seed for the random number generator. Same seed, same game.
 * @param mapDef  Map to play on. Defaults to the MVP skirmish map.
 */
export function createInitialState(
  seed: number,
  mapDef: MapDefinition = skirmish01
): GameState {
  const map = parseMap(mapDef);

  return {
    width: map.width,
    height: map.height,
    tiles: map.tiles,
    units: [
      ...createUnitsFromSpawns('player', map.playerSpawns),
      ...createUnitsFromSpawns('cpu', map.cpuSpawns),
    ],
    activeSide: 'player', // the player always moves first
    turn: 1,
    rngSeed: seed | 0, // normalised to a 32-bit integer
    winner: null,
  };
}

/** Creates one unit at full health and full action points. */
export function createUnit(id: string, side: Side, role: Role, pos: Pos): Unit {
  const stats = UNIT_STATS[role];
  return {
    id,
    side,
    role,
    pos,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    ap: stats.maxAp,
    maxAp: stats.maxAp,
    overwatch: false,
  };
}

/** Ids look like "player-1", "cpu-3". The number follows spawn order. */
function createUnitsFromSpawns(side: Side, spawns: Spawn[]): Unit[] {
  return spawns.map((spawn, index) =>
    createUnit(`${side}-${index + 1}`, side, spawn.role, { ...spawn.pos })
  );
}

// ---------------------------------------------------------------------------
// 2. Looking things up (read-only)
// ---------------------------------------------------------------------------

/** Finds a unit by id, or undefined if it does not exist (or has died). */
export function getUnit(state: Readonly<GameState>, unitId: string): Unit | undefined {
  return state.units.find((unit) => unit.id === unitId);
}

/** Like getUnit, but throws. Use when a missing unit would be a bug. */
export function requireUnit(state: Readonly<GameState>, unitId: string): Unit {
  const unit = getUnit(state, unitId);
  if (!unit) throw new Error(`Unit "${unitId}" does not exist in this state`);
  return unit;
}

/** The unit standing on a tile, if any. */
export function unitAt(state: Readonly<GameState>, pos: Pos): Unit | undefined {
  return state.units.find((unit) => samePos(unit.pos, pos));
}

export function isOccupied(state: Readonly<GameState>, pos: Pos): boolean {
  return unitAt(state, pos) !== undefined;
}

/** All living units of one side. Dead units are removed from the state. */
export function unitsOf(state: Readonly<GameState>, side: Side): Unit[] {
  return state.units.filter((unit) => unit.side === side);
}

export function isInBounds(state: Readonly<GameState>, pos: Pos): boolean {
  return inBounds(state.tiles, pos);
}

/** The terrain at a position, or undefined if the position is off the map. */
export function getTile(state: Readonly<GameState>, pos: Pos): TileType | undefined {
  return isInBounds(state, pos) ? state.tiles[pos.y][pos.x] : undefined;
}

/** The base stats for a unit's role (accuracy, damage, ranges, ...). */
export function statsOf(unit: Readonly<Unit>): Readonly<UnitStats> {
  return UNIT_STATS[unit.role];
}

export function opponentOf(side: Side): Side {
  return side === 'player' ? 'cpu' : 'player';
}

// ---------------------------------------------------------------------------
// 3. Changing a state (each helper returns a NEW state)
// ---------------------------------------------------------------------------

/**
 * The only fields rules code may change on an existing unit.
 * Identity (id, side, role) and maximums (maxHp, maxAp) are fixed on purpose,
 * so a typo elsewhere cannot silently rewrite them.
 */
export type UnitChanges = Partial<Pick<Unit, 'pos' | 'hp' | 'ap' | 'overwatch'>>;

/** Returns a new state where one unit has the given changes applied. */
export function updateUnit(
  state: Readonly<GameState>,
  unitId: string,
  changes: UnitChanges
): GameState {
  requireUnit(state, unitId); // fail loudly on an unknown id
  return {
    ...state,
    units: state.units.map((unit) => (unit.id === unitId ? { ...unit, ...changes } : unit)),
  };
}

/** Returns a new state without the given unit (used when a unit dies). */
export function removeUnit(state: Readonly<GameState>, unitId: string): GameState {
  requireUnit(state, unitId);
  return { ...state, units: state.units.filter((unit) => unit.id !== unitId) };
}

/** Returns a new state with the RNG seed replaced (after a roll). */
export function setRngSeed(state: Readonly<GameState>, seed: number): GameState {
  return { ...state, rngSeed: seed };
}