import { describe, expect, it } from 'vitest';
import {
  checkShot,
  clampHitChance,
  expectedDamage,
  getShootTargets,
  hitChance,
  hitChanceBreakdown,
  performShot,
} from './Combat';
import { createInitialState, getUnit, requireUnit, updateUnit } from './GameState';
import { rollPercent } from './Rng';
import type { GameState, Pos } from './types';

/**
 * A rifleman (player-1) at (0,0) facing an enemy rifleman (cpu-1), both on
 * open ground. Row 0 of the skirmish map has no walls or cover.
 */
function duel(seed: number, targetPos: Pos = { x: 3, y: 0 }): GameState {
  let state = createInitialState(seed);
  state = updateUnit(state, 'player-1', { pos: { x: 0, y: 0 } });
  state = updateUnit(state, 'cpu-1', { pos: targetPos });
  return state;
}

/** Finds a starting seed whose first roll hits (or misses) at the given chance. */
function seedWhere(chance: number, hits: boolean): number {
  for (let seed = 1; seed < 1000; seed++) {
    if ((rollPercent(seed).value <= chance) === hits) return seed;
  }
  throw new Error('No suitable seed found');
}

describe('hitChance', () => {
  it('equals the shooter accuracy inside best range on open ground', () => {
    const state = duel(1, { x: 3, y: 0 });
    const chance = hitChance(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'));
    expect(chance).toBe(70);
  });

  it('loses 5 points per tile beyond best range', () => {
    const state = duel(1, { x: 8, y: 0 }); // 3 tiles past the rifleman's best range of 5
    const chance = hitChance(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'));
    expect(chance).toBe(70 - 15);
  });

  it('loses 25 points when the target stands on cover', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 1 } }); // (4,1) is a cover tile
    const chance = hitChance(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'));
    expect(chance).toBe(70 - 25);
  });

  it('loses 10 points for a reaction shot', () => {
    const state = duel(1, { x: 3, y: 0 });
    const chance = hitChance(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'), true);
    expect(chance).toBe(60);
  });

  it('uses the sniper numbers: 85 accuracy and a best range of 10', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-2', { pos: { x: 0, y: 0 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 11, y: 0 } });
    const sniper = requireUnit(state, 'player-2');
    expect(hitChance(state, sniper, requireUnit(state, 'cpu-1'))).toBe(85 - 5);

    state = updateUnit(state, 'cpu-1', { pos: { x: 12, y: 0 } });
    expect(hitChance(state, sniper, requireUnit(state, 'cpu-1'))).toBe(85 - 10);
  });

  it('reports every part of the number in the breakdown', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'cpu-1', { pos: { x: 11, y: 1 } }); // cover tile, 10 tiles away
    const breakdown = hitChanceBreakdown(
      state,
      requireUnit(state, 'player-1'),
      requireUnit(state, 'cpu-1'),
      true
    );
    expect(breakdown).toEqual({
      accuracy: 70,
      rangePenalty: 25,
      coverPenalty: 25,
      reactionPenalty: 10,
      raw: 10,
      chance: 10,
    });
  });

  it('clamps to the 5-95 range', () => {
    expect(clampHitChance(120)).toBe(95);
    expect(clampHitChance(-10)).toBe(5);
    expect(clampHitChance(50)).toBe(50);
  });

  it('expectedDamage is chance times damage', () => {
    const state = duel(1, { x: 3, y: 0 });
    const damage = expectedDamage(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'));
    expect(damage).toBeCloseTo(0.7 * 3);
  });
});

describe('getShootTargets', () => {
  it('is empty at the start of the match', () => {
    const state = createInitialState(1);
    expect(getShootTargets(state, 'player-2')).toEqual([]);
  });

  it('lists visible enemies when the unit has enough AP', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 4 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 4 } });
    expect(getShootTargets(state, 'player-1').map((u) => u.id)).toEqual(['cpu-1']);
  });

  it('is empty when the unit cannot afford a shot', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 4 }, ap: 1 });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 4 } });
    expect(getShootTargets(state, 'player-1')).toEqual([]);
  });

  it('leaves out enemies hiding behind a wall', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 5 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 5 } });
    expect(getShootTargets(state, 'player-1').map((u) => u.id)).not.toContain('cpu-1');
  });
});

describe('performShot: a hit', () => {
  const state = duel(seedWhere(70, true));
  const result = performShot(state, 'player-1', 'cpu-1');

  it('removes HP equal to the shooter damage and reports the shot', () => {
    expect(result.error).toBeUndefined();
    expect(requireUnit(result.state, 'cpu-1').hp).toBe(10 - 3);
    expect(result.events).toEqual([
      {
        type: 'shot',
        attackerId: 'player-1',
        targetId: 'cpu-1',
        hit: true,
        damage: 3,
        chance: 70,
        reaction: false,
      },
    ]);
  });

  it('spends 2 AP and advances the random seed', () => {
    expect(requireUnit(result.state, 'player-1').ap).toBe(4 - 2);
    expect(result.state.rngSeed).not.toBe(state.rngSeed);
  });

  it('leaves the original state untouched', () => {
    expect(requireUnit(state, 'cpu-1').hp).toBe(10);
    expect(requireUnit(state, 'player-1').ap).toBe(4);
  });
});

describe('performShot: a miss', () => {
  const state = duel(seedWhere(70, false));
  const result = performShot(state, 'player-1', 'cpu-1');

  it('does no damage but still costs AP and uses a roll', () => {
    expect(requireUnit(result.state, 'cpu-1').hp).toBe(10);
    expect(requireUnit(result.state, 'player-1').ap).toBe(2);
    expect(result.state.rngSeed).not.toBe(state.rngSeed);
    expect(result.events).toEqual([
      {
        type: 'shot',
        attackerId: 'player-1',
        targetId: 'cpu-1',
        hit: false,
        damage: 0,
        chance: 70,
        reaction: false,
      },
    ]);
  });
});

describe('performShot: a kill', () => {
  it('removes the target and emits unitDied after the shot event', () => {
    let state = duel(seedWhere(70, true));
    state = updateUnit(state, 'cpu-1', { hp: 3 });

    const result = performShot(state, 'player-1', 'cpu-1');

    expect(getUnit(result.state, 'cpu-1')).toBeUndefined();
    expect(result.events.map((e) => e.type)).toEqual(['shot', 'unitDied']);
  });
});

describe('performShot: reaction shots', () => {
  it('cost no AP, use up the overwatch and take the -10 penalty', () => {
    let state = duel(seedWhere(60, true));
    state = updateUnit(state, 'player-1', { overwatch: true, ap: 0 });

    const result = performShot(state, 'player-1', 'cpu-1', true);

    expect(result.error).toBeUndefined();
    expect(requireUnit(result.state, 'player-1').ap).toBe(0);
    expect(requireUnit(result.state, 'player-1').overwatch).toBe(false);
    expect(result.events[0]).toMatchObject({ type: 'shot', reaction: true, chance: 60, hit: true });
  });

  it('are refused when the unit is not on overwatch', () => {
    const state = duel(1);
    const result = performShot(state, 'player-1', 'cpu-1', true);
    expect(result.error).toMatch(/overwatch/i);
  });
});

describe('performShot: illegal shots change nothing', () => {
  it('rejects a shot without enough AP', () => {
    const state = updateUnit(duel(1), 'player-1', { ap: 1 });
    const result = performShot(state, 'player-1', 'cpu-1');

    expect(result.error).toMatch(/AP/);
    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('rejects a target that is out of sight', () => {
    let state = createInitialState(1);
    state = updateUnit(state, 'player-1', { pos: { x: 2, y: 5 } });
    state = updateUnit(state, 'cpu-1', { pos: { x: 4, y: 5 } }); // wall at (3,5) in between

    const result = performShot(state, 'player-1', 'cpu-1');
    expect(result.error).toMatch(/not visible/);
    expect(result.state).toBe(state);
  });

  it('rejects friendly fire', () => {
    const state = createInitialState(1);
    expect(performShot(state, 'player-1', 'player-2').error).toMatch(/friendly/i);
  });

  it('reports unknown units as errors instead of throwing', () => {
    const state = createInitialState(1);
    expect(performShot(state, 'ghost', 'cpu-1').error).toMatch(/does not exist/);
    expect(performShot(state, 'player-1', 'ghost').error).toMatch(/does not exist/);
  });

  it('checkShot returns null for a legal shot', () => {
    const state = duel(1);
    expect(checkShot(state, requireUnit(state, 'player-1'), requireUnit(state, 'cpu-1'))).toBeNull();
  });
});