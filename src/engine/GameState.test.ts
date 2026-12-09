import { describe, expect, it } from 'vitest';
import { UNIT_STATS } from './Balance';
import {
  createInitialState,
  getTile,
  getUnit,
  isOccupied,
  opponentOf,
  removeUnit,
  requireUnit,
  setRngSeed,
  statsOf,
  unitAt,
  unitsOf,
  updateUnit,
} from './GameState';
import { nextFloat, rollPercent } from './Rng';

describe('createInitialState', () => {
  const state = createInitialState(42);

  it('starts on turn 1 with the player to move and no winner', () => {
    expect(state.turn).toBe(1);
    expect(state.activeSide).toBe('player');
    expect(state.winner).toBeNull();
    expect(state.rngSeed).toBe(42);
  });

  it('creates 4 units per side with unique ids', () => {
    expect(state.units).toHaveLength(8);
    expect(unitsOf(state, 'player')).toHaveLength(4);
    expect(unitsOf(state, 'cpu')).toHaveLength(4);
    expect(new Set(state.units.map((u) => u.id)).size).toBe(8);
  });

  it('starts every unit at full HP and full AP with overwatch off', () => {
    for (const unit of state.units) {
      expect(unit.hp).toBe(unit.maxHp);
      expect(unit.ap).toBe(unit.maxAp);
      expect(unit.overwatch).toBe(false);
      expect(unit.maxHp).toBe(UNIT_STATS[unit.role].maxHp);
    }
  });

  it('places units on distinct, walkable tiles', () => {
    const keys = new Set(state.units.map((u) => `${u.pos.x},${u.pos.y}`));
    expect(keys.size).toBe(8);
    for (const unit of state.units) {
      expect(getTile(state, unit.pos)).toBe('open');
    }
  });

  it('is deterministic for the same seed', () => {
    expect(createInitialState(7)).toEqual(createInitialState(7));
  });
});

describe('lookups', () => {
  const state = createInitialState(1);

  it('finds units by id and by position', () => {
    const sniper = requireUnit(state, 'player-2');
    expect(sniper.role).toBe('sniper');
    expect(unitAt(state, sniper.pos)?.id).toBe('player-2');
    expect(isOccupied(state, sniper.pos)).toBe(true);
  });

  it('returns undefined for unknown ids and empty tiles', () => {
    expect(getUnit(state, 'nobody')).toBeUndefined();
    expect(unitAt(state, { x: 8, y: 0 })).toBeUndefined();
  });

  it('throws from requireUnit on an unknown id', () => {
    expect(() => requireUnit(state, 'nobody')).toThrow(/does not exist/);
  });

  it('getTile returns undefined off the map', () => {
    expect(getTile(state, { x: -1, y: 0 })).toBeUndefined();
    expect(getTile(state, { x: 16, y: 0 })).toBeUndefined();
  });

  it('opponentOf flips the side and statsOf reads the role table', () => {
    expect(opponentOf('player')).toBe('cpu');
    expect(opponentOf('cpu')).toBe('player');
    expect(statsOf(requireUnit(state, 'cpu-2')).damage).toBe(6);
  });
});

describe('immutable updates', () => {
  const state = createInitialState(1);

  it('updateUnit returns a new state and leaves the original untouched', () => {
    const next = updateUnit(state, 'player-1', { hp: 4, ap: 0 });

    expect(next).not.toBe(state);
    expect(requireUnit(next, 'player-1').hp).toBe(4);
    expect(requireUnit(next, 'player-1').ap).toBe(0);
    expect(requireUnit(state, 'player-1').hp).toBe(10);
  });

  it('updateUnit keeps other units as the same objects', () => {
    const next = updateUnit(state, 'player-1', { hp: 4 });
    expect(requireUnit(next, 'player-2')).toBe(requireUnit(state, 'player-2'));
  });

  it('updateUnit throws on an unknown unit', () => {
    expect(() => updateUnit(state, 'nobody', { hp: 1 })).toThrow();
  });

  it('removeUnit drops the unit from the new state only', () => {
    const next = removeUnit(state, 'cpu-1');
    expect(getUnit(next, 'cpu-1')).toBeUndefined();
    expect(unitsOf(next, 'cpu')).toHaveLength(3);
    expect(getUnit(state, 'cpu-1')).toBeDefined();
  });

  it('setRngSeed replaces only the seed', () => {
    const next = setRngSeed(state, 99);
    expect(next.rngSeed).toBe(99);
    expect(state.rngSeed).toBe(1);
    expect(next.units).toBe(state.units);
  });
});

describe('Rng', () => {
  it('is deterministic: same seed gives the same value and next seed', () => {
    expect(nextFloat(123)).toEqual(nextFloat(123));
  });

  it('returns floats in [0, 1)', () => {
    let seed = 5;
    for (let i = 0; i < 1000; i++) {
      const r = nextFloat(seed);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(1);
      seed = r.seed;
    }
  });

  it('rollPercent returns integers from 1 to 100', () => {
    let seed = 11;
    for (let i = 0; i < 1000; i++) {
      const r = rollPercent(seed);
      expect(Number.isInteger(r.value)).toBe(true);
      expect(r.value).toBeGreaterThanOrEqual(1);
      expect(r.value).toBeLessThanOrEqual(100);
      seed = r.seed;
    }
  });

  it('advances the seed so consecutive rolls differ', () => {
    const first = rollPercent(1);
    const second = rollPercent(first.seed);
    expect(second.seed).not.toBe(first.seed);
  });
});