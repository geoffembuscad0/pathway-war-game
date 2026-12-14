/**
 * Pathfinding.ts
 *
 * Where can a unit go, and how does it get there? This file answers three
 * questions:
 *
 *   1. Which tiles can this unit reach with its AP?   -> getReachableTiles
 *   2. What is the cheapest route to one of them?     -> findPath
 *   3. Is a route someone handed us legal?            -> checkPath (and pathCost)
 *
 * The rules (see documentation.md, "Actions and rules"):
 *   - Movement is 4-directional: up, down, left, right. No diagonals.
 *   - Entering a tile costs the terrain's move cost (open 1, cover 2).
 *   - Walls cannot be entered.
 *   - Tiles occupied by OTHER units cannot be entered or passed through,
 *     whether friend or foe. (Units still do not block line of sight.)
 *   - A route may not cost more than the unit's current AP.
 *
 * HOW THE SEARCH WORKS
 * One search from the unit's tile, limited by its AP, finds the cheapest cost
 * to every reachable tile and remembers how it got there. That single result
 * answers both "which tiles?" and "what path?".
 *
 * The build plan mentioned A*. A* only pays off when searching far toward one
 * goal; here the AP budget keeps every search tiny (at most a few dozen tiles)
 * and we usually want ALL reachable tiles for highlighting, so this plain
 * "cheapest first" search (Dijkstra) is simpler and just as fast.
 *
 * This file only reads state; it never changes it. Overwatch interruptions
 * during a move are handled by applyAction, step by step along the path.
 */

import { getUnit, isInBounds, requireUnit, unitAt } from './GameState';
import { TERRAIN, neighbors4, posKey, samePos, tileAt } from './Grid';
import type { GameState, Pos, Unit } from './types';

// ---------------------------------------------------------------------------
// The search (shared by the two queries below)
// ---------------------------------------------------------------------------

interface SearchResult {
  /** Cheapest cost to reach each tile. Includes the start tile at cost 0. */
  costs: Map<string, number>;
  /** For each reached tile, the tile we stepped from. The start has no entry. */
  cameFrom: Map<string, Pos>;
}

/**
 * Cheapest-first flood fill from the unit's tile, never spending more than `budget`.
 *
 * Costs are small whole numbers and every tile costs at least 1, so instead of
 * a priority queue we keep one list ("bucket") per total cost and work through
 * them from cheapest to dearest. Within a bucket, tiles are handled in the
 * order they were found, so the same state always gives the same paths.
 */
function search(state: Readonly<GameState>, unit: Unit, budget: number): SearchResult {
  const limit = Math.max(0, Math.floor(budget));
  const costs = new Map<string, number>([[posKey(unit.pos), 0]]);
  const cameFrom = new Map<string, Pos>();

  const buckets: Pos[][] = Array.from({ length: limit + 1 }, () => []);
  buckets[0].push(unit.pos);

  for (let cost = 0; cost <= limit; cost++) {
    for (const current of buckets[cost]) {
      // Skip stale entries: this tile was reached more cheaply after being queued here.
      if (costs.get(posKey(current)) !== cost) continue;

      for (const next of neighbors4(state.tiles, current)) {
        const occupant = unitAt(state, next);
        if (occupant && occupant.id !== unit.id) continue; // other units block movement

        const newCost = cost + TERRAIN[tileAt(state.tiles, next)].moveCost;
        if (newCost > limit) continue;

        const knownCost = costs.get(posKey(next));
        if (knownCost !== undefined && knownCost <= newCost) continue;

        costs.set(posKey(next), newCost);
        cameFrom.set(posKey(next), current);
        buckets[newCost].push(next);
      }
    }
  }
  return { costs, cameFrom };
}

// ---------------------------------------------------------------------------
// 1. Where can I go?
// ---------------------------------------------------------------------------

/**
 * Every tile the unit can move to, with the AP it would cost.
 * Keys are "x,y" (see posKey). The unit's own tile is not included.
 *
 * @param budget  AP to plan with. Defaults to the unit's current AP.
 */
export function getReachableTiles(
  state: Readonly<GameState>,
  unitId: string,
  budget?: number
): Map<string, number> {
  const unit = requireUnit(state, unitId);
  const { costs } = search(state, unit, budget ?? unit.ap);
  costs.delete(posKey(unit.pos));
  return costs;
}

// ---------------------------------------------------------------------------
// 2. How do I get there?
// ---------------------------------------------------------------------------

/**
 * The cheapest route to `to`, as a list of tiles that EXCLUDES the unit's own
 * tile (the same shape as the `move` action's path).
 *
 * Returns null when there is no route: the tile is a wall, occupied, off the
 * map, too expensive, or simply the unit's own tile.
 *
 * @param budget  AP to plan with. Defaults to the unit's current AP.
 */
export function findPath(
  state: Readonly<GameState>,
  unitId: string,
  to: Pos,
  budget?: number
): Pos[] | null {
  const unit = requireUnit(state, unitId);
  if (samePos(unit.pos, to)) return null;

  const { costs, cameFrom } = search(state, unit, budget ?? unit.ap);
  if (!costs.has(posKey(to))) return null;

  // Walk backwards from the goal to the start, then flip.
  const path: Pos[] = [];
  let step: Pos | undefined = to;
  while (step && !samePos(step, unit.pos)) {
    path.push({ x: step.x, y: step.y });
    step = cameFrom.get(posKey(step));
  }
  return path.reverse();
}

// ---------------------------------------------------------------------------
// 3. Is this route legal?
// ---------------------------------------------------------------------------

/** Total AP a route costs. Assumes every tile is on the map (use checkPath first). */
export function pathCost(state: Readonly<GameState>, path: Pos[]): number {
  return path.reduce((total, step) => total + TERRAIN[tileAt(state.tiles, step)].moveCost, 0);
}

/**
 * Returns null when the route is legal, or a short message explaining why not.
 * Used by applyAction to validate `move` actions, whoever created them.
 *
 * The route must start next to the unit, move one tile at a time, stay on the
 * map, avoid walls and other units, and cost no more than the unit's AP.
 */
export function checkPath(state: Readonly<GameState>, unitId: string, path: Pos[]): string | null {
  const unit = getUnit(state, unitId);
  if (!unit) return `Unit "${unitId}" does not exist`;
  if (path.length === 0) return 'Path is empty';

  let previous = unit.pos;
  let cost = 0;

  for (const step of path) {
    if (!isInBounds(state, step)) return 'Path leaves the map';

    const stepLength = Math.abs(step.x - previous.x) + Math.abs(step.y - previous.y);
    if (stepLength !== 1) return 'Path is not contiguous';

    const tile = tileAt(state.tiles, step);
    if (tile === 'wall') return 'Path crosses a wall';

    const occupant = unitAt(state, step);
    if (occupant && occupant.id !== unit.id) return 'Path crosses an occupied tile';

    cost += TERRAIN[tile].moveCost;
    if (cost > unit.ap) return 'Not enough AP to move that far';

    previous = step;
  }
  return null;
}