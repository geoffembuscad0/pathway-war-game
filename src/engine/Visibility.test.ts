import { describe, expect, it } from 'vitest';
import { createInitialState, requireUnit, updateUnit } from './GameState';
import { canSee, hasLineOfSight, lineBetween, visibleEnemiesOf } from './Visibility';
import type { TileType } from './types';

const TILE_FOR: Record<string, TileType> = { '.': 'open', c: 'cover', '#': 'wall' };

/** Builds a tiny test map from strings: . open, c cover, # wall. */
function tiles(...rows: string[]): TileType[][] {
  return rows.map((row) => [...row].map((ch) => TILE_FOR[ch]));
}

describe('lineBetween', () => {
  it('includes both ends of a straight line', () => {
    expect(lineBetween({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
  });

  it('walks a perfect diagonal tile by tile', () => {
    expect(lineBetween({ x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
  });

  it('returns a single tile when both ends are the same', () => {
    expect(lineBetween({ x: 4, y: 4 }, { x: 4, y: 4 })).toEqual([{ x: 4, y: 4 }]);
  });
});

describe('hasLineOfSight', () => {
  it('is clear across open ground', () => {
    const map = tiles('.....', '.....');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 4, y: 1 })).toBe(true);
  });

  it('is blocked by a wall in between, in both directions', () => {
    const map = tiles('..#..');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(false);
    expect(hasLineOfSight(map, { x: 4, y: 0 }, { x: 0, y: 0 })).toBe(false);
  });

  it('is not blocked by cover', () => {
    const map = tiles('.c.');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 2, y: 0 })).toBe(true);
  });

  it('lets you see the wall tile you are looking at (ends never block)', () => {
    const map = tiles('..#');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 2, y: 0 })).toBe(true);
  });

  it('is blocked by a wall that sits on a sloped line, and stays symmetric', () => {
    const map = tiles('....', '.#..', '....');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 3, y: 2 })).toBe(false);
    expect(hasLineOfSight(map, { x: 3, y: 2 }, { x: 0, y: 0 })).toBe(false);
  });

  it('returns false when either tile is off the map', () => {
    const map = tiles('...');
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 5, y: 0 })).toBe(false);
    expect(hasLineOfSight(map, { x: -1, y: 0 }, { x: 1, y: 0 })).toBe(false);
  });

  it('is symmetric for every pair of tiles on the skirmish map', () => {
    const map = createInitialState(1).tiles;
    for (let ay = 0; ay < map.length; ay++) {
      for (let ax = 0; ax < map[0].length; ax++) {
        for (let by = 0; by < map.length; by++) {
          for (let bx = 0; bx < map[0].length; bx++) {
            const forward = hasLineOfSight(map, { x: ax, y: ay }, { x: bx, y: by });
            const backward = hasLineOfSight(map, { x: bx, y: by }, { x: ax, y: ay });
            if (forward !== backward) {
              throw new Error(`Asymmetric visibility between (${ax},${ay}) and (${bx},${by})`);
            }
          }
        }
      }
    }
  });
});

describe('canSee', () => {
  const state = createInitialState(1);

  it('respects the sight range (Chebyshev distance)', () => {
    // Row 0 of the skirmish map is completely open.
    expect(canSee(state, { x: 0, y: 0 }, { x: 8, y: 0 }, 8)).toBe(true);
    expect(canSee(state, { x: 0, y: 0 }, { x: 9, y: 0 }, 8)).toBe(false);
  });

  it('is blocked by the pillar in front of the player spawns', () => {
    // Walls at (3,5) and (3,6).
    expect(canSee(state, { x: 2, y: 5 }, { x: 4, y: 5 }, 8)).toBe(false);
    // Same distance one row up has no wall in the way.
    expect(canSee(state, { x: 2, y: 4 }, { x: 4, y: 4 }, 8)).toBe(true);
  });

  it('is blocked by the central wall bracket', () => {
    // Walls at (7,3) and (8,3).
    expect(canSee(state, { x: 6, y: 3 }, { x: 9, y: 3 }, 8)).toBe(false);
  });
});

describe('visibleEnemiesOf', () => {
  it('sees nobody at the start of the match (spawns are 13 tiles apart)', () => {
    const state = createInitialState(1);
    const sniper = requireUnit(state, 'player-2'); // sight range 12
    expect(visibleEnemiesOf(state, sniper)).toEqual([]);
  });

  it('sees an enemy standing in the open within range', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 4 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 4 } });

    const seen = visibleEnemiesOf(state, requireUnit(state, 'player-1'));
    expect(seen.map((u) => u.id)).toEqual(['cpu-1']);
  });

  it('does not see an enemy hiding behind a wall, and the enemy cannot see back', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 5 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 5 } });

    const playerSees = visibleEnemiesOf(state, requireUnit(state, 'player-1'));
    const cpuSees = visibleEnemiesOf(state, requireUnit(state, 'cpu-1'));

    expect(playerSees.map((u) => u.id)).not.toContain('cpu-1');
    expect(cpuSees.map((u) => u.id)).not.toContain('player-1');
  });
});
