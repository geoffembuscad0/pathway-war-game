import { describe, expect, it } from 'vitest';
import { createInitialState, updateUnit } from './GameState';
import { checkPath, findPath, getReachableTiles, pathCost } from './Pathfinding';
import type { GameState, Pos, Role } from './types';

/**
 * Builds a tiny game from ASCII rows: . open, c cover, # wall,
 * P player spawn, E CPU spawn. Units are named player-1, player-2, ... and
 * cpu-1, ... in scan order, all riflemen with 4 AP.
 */
function makeState(...rows: string[]): GameState {
  const count = (marker: string): number => rows.join('').split(marker).length - 1;
  return createInitialState(1, {
    name: 'test',
    layout: rows,
    playerRoles: new Array<Role>(count('P')).fill('rifleman'),
    cpuRoles: new Array<Role>(count('E')).fill('rifleman'),
  });
}

/** A plain-object view of a reachable map, so tests can compare it directly. */
function reachable(state: GameState, unitId: string, budget?: number): Record<string, number> {
  return Object.fromEntries(getReachableTiles(state, unitId, budget));
}

describe('getReachableTiles', () => {
  it('costs 1 AP per open tile and stops at the AP limit', () => {
    const state = makeState('P....E');
    expect(reachable(state, 'player-1')).toEqual({ '1,0': 1, '2,0': 2, '3,0': 3, '4,0': 4 });
  });

  it('does not include the unit own tile', () => {
    const state = makeState('P....E');
    expect(getReachableTiles(state, 'player-1').has('0,0')).toBe(false);
  });

  it('costs 2 AP to enter a cover tile', () => {
    const state = makeState('Pc...E');
    expect(reachable(state, 'player-1')).toEqual({ '1,0': 2, '2,0': 3, '3,0': 4 });
  });

  it('cannot enter walls, so it routes around them', () => {
    const state = makeState('P.#.E', '.....');
    expect(reachable(state, 'player-1')).toEqual({
      '1,0': 1,
      '0,1': 1,
      '1,1': 2,
      '2,1': 3,
      '3,1': 4,
    });
  });

  it('reaches further when given a bigger budget', () => {
    const state = makeState('P.#.E', '.....');
    expect(getReachableTiles(state, 'player-1', 6).get('3,0')).toBe(5);
  });

  it('follows the unit current AP', () => {
    const state = updateUnit(makeState('P....E'), 'player-1', { ap: 2 });
    expect(reachable(state, 'player-1')).toEqual({ '1,0': 1, '2,0': 2 });
  });

  it('is empty for a unit with no AP', () => {
    const state = updateUnit(makeState('P....E'), 'player-1', { ap: 0 });
    expect(getReachableTiles(state, 'player-1').size).toBe(0);
  });

  it('is blocked by friendly units, and cannot enter enemy tiles', () => {
    const state = makeState('PP...E'); // player-1 at 0, player-2 at 1, cpu-1 at 5
    expect(getReachableTiles(state, 'player-1').size).toBe(0); // boxed in by player-2
    expect(reachable(state, 'player-2')).toEqual({ '2,0': 1, '3,0': 2, '4,0': 3 });
  });

  it('throws for an unknown unit', () => {
    expect(() => getReachableTiles(makeState('P.E'), 'ghost')).toThrow(/does not exist/);
  });
});

describe('findPath', () => {
  it('returns a legal route that excludes the start and ends at the goal', () => {
    const state = makeState('P.#.E', '.....');
    const path = findPath(state, 'player-1', { x: 3, y: 1 });

    expect(path).not.toBeNull();
    expect(path).toHaveLength(4);
    expect(path![path!.length - 1]).toEqual({ x: 3, y: 1 });
    expect(path).not.toContainEqual({ x: 0, y: 0 });
    expect(path).not.toContainEqual({ x: 2, y: 0 }); // the wall
    expect(checkPath(state, 'player-1', path!)).toBeNull();
    expect(pathCost(state, path!)).toBe(4);
  });

  it('is deterministic: the same question gives the same route', () => {
    const state = makeState('P.#.E', '.....');
    expect(findPath(state, 'player-1', { x: 3, y: 1 })).toEqual(
      findPath(state, 'player-1', { x: 3, y: 1 })
    );
  });

  it('prefers the cheaper route over the shorter one', () => {
    // Straight along the top costs 8 (three cover tiles); the detour along the bottom costs 7.
    const state = makeState('P.ccc.E', '.......');
    const path = findPath(state, 'player-1', { x: 5, y: 0 }, 10);

    expect(path).toHaveLength(7);
    expect(pathCost(state, path!)).toBe(7);
  });

  it('returns null for the unit own tile, a wall, an occupied tile or off the map', () => {
    const state = makeState('P.#.E', '.....');
    expect(findPath(state, 'player-1', { x: 0, y: 0 })).toBeNull();
    expect(findPath(state, 'player-1', { x: 2, y: 0 })).toBeNull();
    expect(findPath(state, 'player-1', { x: 4, y: 0 })).toBeNull();
    expect(findPath(state, 'player-1', { x: 9, y: 9 })).toBeNull();
  });

  it('returns null when the goal costs more than the AP available', () => {
    const state = updateUnit(makeState('P....E'), 'player-1', { ap: 2 });
    expect(findPath(state, 'player-1', { x: 3, y: 0 })).toBeNull();
    expect(findPath(state, 'player-1', { x: 2, y: 0 })).toHaveLength(2);
  });
});

describe('checkPath', () => {
  const state = makeState('P....E');

  it('accepts a legal route', () => {
    expect(checkPath(state, 'player-1', [{ x: 1, y: 0 }, { x: 2, y: 0 }])).toBeNull();
  });

  it('rejects an empty route', () => {
    expect(checkPath(state, 'player-1', [])).toMatch(/empty/);
  });

  it('rejects a route that does not start next to the unit', () => {
    expect(checkPath(state, 'player-1', [{ x: 2, y: 0 }])).toMatch(/contiguous/);
  });

  it('rejects a route that skips tiles or moves diagonally', () => {
    const open = makeState('P....E', '......');
    expect(checkPath(open, 'player-1', [{ x: 1, y: 1 }])).toMatch(/contiguous/);
  });

  it('rejects a route off the map', () => {
    expect(checkPath(state, 'player-1', [{ x: -1, y: 0 }])).toMatch(/leaves the map/);
  });

  it('rejects a route through a wall', () => {
    const walled = makeState('P.#.E', '.....');
    expect(checkPath(walled, 'player-1', [{ x: 1, y: 0 }, { x: 2, y: 0 }])).toMatch(/wall/);
  });

  it('rejects a route through another unit', () => {
    const path = [1, 2, 3, 4, 5].map((x): Pos => ({ x, y: 0 })); // ends on the enemy at x=5
    expect(checkPath(state, 'player-1', path)).toMatch(/occupied/);
  });

  it('rejects a route that costs more AP than the unit has', () => {
    const tired = updateUnit(state, 'player-1', { ap: 2 });
    const path = [1, 2, 3].map((x): Pos => ({ x, y: 0 }));
    expect(checkPath(tired, 'player-1', path)).toMatch(/AP/);
  });

  it('counts cover tiles at double cost', () => {
    const covered = makeState('Pcc.E');
    // Two cover tiles cost 4 AP in total: exactly affordable.
    expect(checkPath(covered, 'player-1', [{ x: 1, y: 0 }, { x: 2, y: 0 }])).toBeNull();
    const tired = updateUnit(covered, 'player-1', { ap: 3 });
    expect(checkPath(tired, 'player-1', [{ x: 1, y: 0 }, { x: 2, y: 0 }])).toMatch(/AP/);
  });

  it('reports an unknown unit instead of throwing', () => {
    expect(checkPath(state, 'ghost', [{ x: 1, y: 0 }])).toMatch(/does not exist/);
  });
});

describe('on the skirmish map', () => {
  it('every reachable tile has a legal path that costs exactly what the search said', () => {
    const state = createInitialState(1);
    const reachableTiles = getReachableTiles(state, 'player-1');
    expect(reachableTiles.size).toBeGreaterThan(0);

    for (const [key, cost] of reachableTiles) {
      const [x, y] = key.split(',').map(Number);
      const path = findPath(state, 'player-1', { x, y });

      expect(path).not.toBeNull();
      expect(checkPath(state, 'player-1', path!)).toBeNull();
      expect(pathCost(state, path!)).toBe(cost);
      expect(cost).toBeLessThanOrEqual(4);
    }
  });

  it('never offers a wall or an occupied tile', () => {
    const state = createInitialState(1);
    for (const key of getReachableTiles(state, 'player-1').keys()) {
      const [x, y] = key.split(',').map(Number);
      expect(state.tiles[y][x]).not.toBe('wall');
      expect(state.units.some((u) => u.pos.x === x && u.pos.y === y)).toBe(false);
    }
  });
});