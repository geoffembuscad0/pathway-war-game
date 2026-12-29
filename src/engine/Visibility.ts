/**
 * Visibility.ts
 *
 * Who can see what. This file answers three questions:
 *
 *   1. Which tiles lie on the line between two tiles?   -> lineBetween
 *   2. Is that line clear of walls?                     -> hasLineOfSight
 *   3. Can a unit at A see something at B?              -> canSee (adds sight range)
 *   4. What can a whole side see (fog of war)?          -> visibleTilesOf, unitsHiddenFrom
 *
 * The rules (see Documentation.md, "Line of sight"):
 *   - A straight line is traced between tile centres (Bresenham).
 *   - A WALL tile on the line blocks sight. Open and cover tiles do not.
 *   - Units never block sight.
 *   - The two end tiles never block themselves, so you can see a wall face
 *     right in front of you, and standing in cover does not hide you from
 *     the tile you are looking at.
 *   - Sight range uses Chebyshev distance, the same as shooting range.
 *   - Line of sight is SYMMETRIC: walls hide A from B exactly as they hide B from A.
 *     Sight RANGE belongs to each unit, so a Sniper (12) can see a Rifleman (8) that
 *     cannot see it back.
 *
 * This file only reads state; it never changes it. The CPU uses it too, so
 * the CPU can only target what it could really see, even with fog of war off.
 */

import { opponentOf, statsOf, unitsOf } from './GameState';
import { TERRAIN, distance, inBounds, posKey, tileAt } from './Grid';
import type { GameState, Pos, Side, TileType, Unit } from './types';

// ---------------------------------------------------------------------------
// 1. The line between two tiles
// ---------------------------------------------------------------------------

/**
 * Every tile on the straight line from `a` to `b`, both ends included,
 * in order from `a` to `b` (Bresenham's line algorithm, integer maths only).
 */
export function lineBetween(a: Pos, b: Pos): Pos[] {
  const tiles: Pos[] = [];

  let x = a.x;
  let y = a.y;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const stepX = a.x < b.x ? 1 : -1;
  const stepY = a.y < b.y ? 1 : -1;
  let error = dx - dy;

  for (;;) {
    tiles.push({ x, y });
    if (x === b.x && y === b.y) return tiles;

    const doubled = 2 * error;
    if (doubled > -dy) {
      error -= dy;
      x += stepX;
    }
    if (doubled < dx) {
      error += dx;
      y += stepY;
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Is the line clear?
// ---------------------------------------------------------------------------

/**
 * True when no wall sits between the two tiles. Ignores distance and units.
 *
 * Bresenham can pick a slightly different line depending on which end it
 * starts from. To keep visibility symmetric, we always trace from the same
 * end (the one nearer the top-left of the map), whichever order the caller
 * passes the tiles in.
 */
export function hasLineOfSight(tiles: TileType[][], from: Pos, to: Pos): boolean {
  if (!inBounds(tiles, from) || !inBounds(tiles, to)) return false;

  const [start, end] = comesFirst(from, to) ? [from, to] : [to, from];
  const line = lineBetween(start, end);

  // Skip index 0 and the last index: the end tiles never block themselves.
  for (let i = 1; i < line.length - 1; i++) {
    if (TERRAIN[tileAt(tiles, line[i])].blocksSight) return false;
  }
  return true;
}

/** Reading order: top row first, then left to right. Gives every pair one fixed direction. */
function comesFirst(a: Pos, b: Pos): boolean {
  return a.y < b.y || (a.y === b.y && a.x <= b.x);
}

// ---------------------------------------------------------------------------
// 3. Sight: line of sight plus range
// ---------------------------------------------------------------------------

/**
 * Can something at `from` see `to`, given how far it can see?
 * The same check decides who may shoot, who triggers overwatch, and who the
 * CPU is allowed to target.
 */
export function canSee(
  state: Readonly<GameState>,
  from: Pos,
  to: Pos,
  sightRange: number
): boolean {
  if (distance(from, to) > sightRange) return false;
  return hasLineOfSight(state.tiles, from, to);
}

/** Every enemy this unit can currently see, using its role's sight range. */
export function visibleEnemiesOf(state: Readonly<GameState>, viewer: Unit): Unit[] {
  const sightRange = statsOf(viewer).sightRange;
  return unitsOf(state, opponentOf(viewer.side)).filter((enemy) =>
    canSee(state, viewer.pos, enemy.pos, sightRange)
  );
}

// ---------------------------------------------------------------------------
// 4. Fog of war: what a whole side can see
// ---------------------------------------------------------------------------

/**
 * Every tile (as an "x,y" key, see posKey) that at least one living unit of
 * `side` can see: inside the unit's sight range and not behind a wall. A unit
 * always sees its own tile. The renderer dims every other tile.
 *
 * This is the same rule that decides who may shoot, so a tile is fogged for you
 * exactly when none of your units could target something standing on it.
 */
export function visibleTilesOf(state: Readonly<GameState>, side: Side): Set<string> {
  const seen = new Set<string>();

  for (const unit of unitsOf(state, side)) {
    const range = statsOf(unit).sightRange;
    const top = Math.max(0, unit.pos.y - range);
    const bottom = Math.min(state.height - 1, unit.pos.y + range);
    const left = Math.max(0, unit.pos.x - range);
    const right = Math.min(state.width - 1, unit.pos.x + range);

    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const tile = { x, y };
        const key = posKey(tile);
        if (!seen.has(key) && canSee(state, unit.pos, tile, range)) seen.add(key);
      }
    }
  }
  return seen;
}

/** The ids of the enemy units that `side` cannot see right now (they stand in the fog). */
export function unitsHiddenFrom(state: Readonly<GameState>, side: Side): Set<string> {
  const visible = visibleTilesOf(state, side);
  const hidden = new Set<string>();
  for (const enemy of unitsOf(state, opponentOf(side))) {
    if (!visible.has(posKey(enemy.pos))) hidden.add(enemy.id);
  }
  return hidden;
}