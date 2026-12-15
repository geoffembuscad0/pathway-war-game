import { describe, expect, it } from 'vitest';
import { createInitialState, getUnit, requireUnit, setRngSeed, updateUnit } from './GameState';
import { rollPercent } from './Rng';
import { applyAction } from './TurnManager';
import type { GameState, Pos, Role } from './types';

/** ASCII rows: . open, # wall, P player spawn, E CPU spawn. All units are riflemen. */
function makeState(...rows: string[]): GameState {
  const count = (marker: string): number => rows.join('').split(marker).length - 1;
  return createInitialState(1, {
    name: 'test',
    layout: rows,
    playerRoles: new Array<Role>(count('P')).fill('rifleman'),
    cpuRoles: new Array<Role>(count('E')).fill('rifleman'),
  });
}

/** Sets a seed whose next roll hits at the given chance. */
function forceHit(state: GameState, chance: number): GameState {
  for (let seed = 1; seed < 1000; seed++) {
    if (rollPercent(seed).value <= chance) return setRngSeed(state, seed);
  }
  throw new Error('No suitable seed found');
}

const row = (...xs: number[]): Pos[] => xs.map((x) => ({ x, y: 0 }));

describe('turn ownership and illegal actions', () => {
  const state = makeState('P....E');

  it('rejects a unit acting outside its phase', () => {
    const result = applyAction(state, { type: 'overwatch', unitId: 'cpu-1' });
    expect(result.error).toMatch(/phase/);
    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('rejects ending the other side phase', () => {
    expect(applyAction(state, { type: 'endTurn', side: 'cpu' }).error).toMatch(/phase/);
  });

  it('rejects an unknown unit', () => {
    const result = applyAction(state, { type: 'overwatch', unitId: 'ghost' });
    expect(result.error).toMatch(/does not exist/);
  });

  it('rejects an illegal path and changes nothing', () => {
    const result = applyAction(state, { type: 'move', unitId: 'player-1', path: row(2) });
    expect(result.error).toMatch(/contiguous/);
    expect(result.state).toBe(state);
  });
});

describe('move', () => {
  it('moves the unit and charges AP without touching the original state', () => {
    const state = makeState('P....E');
    const result = applyAction(state, { type: 'move', unitId: 'player-1', path: row(1, 2) });

    expect(requireUnit(result.state, 'player-1').pos).toEqual({ x: 2, y: 0 });
    expect(requireUnit(result.state, 'player-1').ap).toBe(2);
    expect(result.events).toEqual([{ type: 'moved', unitId: 'player-1', path: row(1, 2) }]);
    expect(requireUnit(state, 'player-1').pos).toEqual({ x: 0, y: 0 });
  });
});

describe('overwatch', () => {
  it('ends the unit turn and sets overwatch', () => {
    const result = applyAction(makeState('P....E'), { type: 'overwatch', unitId: 'player-1' });

    expect(requireUnit(result.state, 'player-1')).toMatchObject({ ap: 0, overwatch: true });
    expect(result.events).toEqual([{ type: 'overwatchSet', unitId: 'player-1' }]);
  });

  it('needs 2 AP', () => {
    const state = updateUnit(makeState('P....E'), 'player-1', { ap: 1 });
    expect(applyAction(state, { type: 'overwatch', unitId: 'player-1' }).error).toMatch(/AP/);
  });

  // The watcher at (2,2) can only see (2,0) of the top row: walls hide the rest.
  const corridor = updateUnit(makeState('P...', '##.#', '##E#'), 'cpu-1', { overwatch: true });

  it('fires mid-path and splits the moved event around the shot', () => {
    const result = applyAction(corridor, { type: 'move', unitId: 'player-1', path: row(1, 2, 3) });

    expect(result.events).toMatchObject([
      { type: 'moved', path: row(1, 2) },
      { type: 'shot', attackerId: 'cpu-1', reaction: true, chance: 60 },
      { type: 'moved', path: row(3) },
    ]);
    expect(requireUnit(result.state, 'player-1').ap).toBe(1);
    expect(requireUnit(result.state, 'cpu-1').overwatch).toBe(false);
  });

  it('fires only once, even if the mover stays in sight', () => {
    const state = updateUnit(makeState('P....E'), 'cpu-1', { overwatch: true });
    const result = applyAction(state, { type: 'move', unitId: 'player-1', path: row(1, 2, 3) });

    expect(result.events.map((e) => e.type)).toEqual(['moved', 'shot', 'moved']);
  });

  it('stops a mover that dies and ends the game if it was the last one', () => {
    const state = forceHit(updateUnit(corridor, 'player-1', { hp: 3 }), 60);
    const result = applyAction(state, { type: 'move', unitId: 'player-1', path: row(1, 2, 3) });

    expect(result.events.map((e) => e.type)).toEqual(['moved', 'shot', 'unitDied', 'gameOver']);
    expect(result.events[0]).toMatchObject({ path: row(1, 2) });
    expect(getUnit(result.state, 'player-1')).toBeUndefined();
    expect(result.state.winner).toBe('cpu');
  });
});

describe('endTurn', () => {
  it('switches phases and counts a turn when play returns to the player', () => {
    const first = applyAction(makeState('P....E'), { type: 'endTurn', side: 'player' });
    expect(first.state.activeSide).toBe('cpu');
    expect(first.state.turn).toBe(1);
    expect(first.events).toEqual([{ type: 'turnChanged', side: 'cpu', turn: 1 }]);

    const second = applyAction(first.state, { type: 'endTurn', side: 'cpu' });
    expect(second.state.activeSide).toBe('player');
    expect(second.state.turn).toBe(2);
  });

  it('readies only the side whose phase is starting', () => {
    let state = makeState('P....E');
    state = updateUnit(state, 'player-1', { ap: 0, overwatch: true });
    state = updateUnit(state, 'cpu-1', { ap: 1, overwatch: true });

    const next = applyAction(state, { type: 'endTurn', side: 'player' }).state;

    expect(requireUnit(next, 'cpu-1')).toMatchObject({ ap: 4, overwatch: false });
    expect(requireUnit(next, 'player-1')).toMatchObject({ ap: 0, overwatch: true });
  });
});

describe('victory', () => {
  const shoot = { type: 'shoot', unitId: 'player-1', targetId: 'cpu-1' } as const;

  it('does not end the game while the other side has units left', () => {
    const state = forceHit(updateUnit(makeState('P..EE'), 'cpu-1', { hp: 3 }), 70);
    const result = applyAction(state, shoot);

    expect(result.events.map((e) => e.type)).toEqual(['shot', 'unitDied']);
    expect(result.state.winner).toBeNull();
  });

  it('declares a winner on the last kill and then refuses further actions', () => {
    const state = forceHit(updateUnit(makeState('P..E'), 'cpu-1', { hp: 3 }), 70);
    const result = applyAction(state, shoot);

    expect(result.events.map((e) => e.type)).toEqual(['shot', 'unitDied', 'gameOver']);
    expect(result.state.winner).toBe('player');
    expect(applyAction(result.state, { type: 'endTurn', side: 'player' }).error).toMatch(/over/);
  });
});