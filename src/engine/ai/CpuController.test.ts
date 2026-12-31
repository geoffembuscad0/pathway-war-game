import { describe, expect, it } from 'vitest';
import { createInitialState } from '../GameState';
import { applyAction } from '../TurnManager';
import type { Controller, Side } from '../types';
import { CpuController } from './CpuController';
import { SimpleCpuController } from './SimpleCpuController';

interface MatchResult {
  winner: Side | null;
  turns: number;
  /** Actions the engine refused. Must always be 0. */
  illegal: number;
  /** Turns whose plan did not end with endTurn. Must always be 0. */
  unterminated: number;
}

/** Plays a whole match with a controller per side. The controllers are side-agnostic, so either can play either side. */
function playMatch(seed: number, controllers: Record<Side, Controller>, maxTurns = 60): MatchResult {
  let state = createInitialState(seed);
  let illegal = 0;
  let unterminated = 0;

  while (!state.winner && state.turn <= maxTurns) {
    const side = state.activeSide;
    for (const action of controllers[side].takeTurn(state, side)) {
      const result = applyAction(state, action);
      if (result.error) illegal++;
      else state = result.state;
      if (state.winner) break;
    }

    if (!state.winner && state.activeSide === side) {
      unterminated++; // the plan forgot endTurn; end it so the match can go on
      state = applyAction(state, { type: 'endTurn', side }).state;
    }
  }
  return { winner: state.winner, turns: state.turn, illegal, unterminated };
}

const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);

/** Each of these plays 25 whole matches, which can top vitest's 5 second default on a slow machine. */
const SLOW_TEST_MS = 60_000;

describe.each([
  ['SimpleCpuController', () => new SimpleCpuController()],
  ['CpuController', () => new CpuController()],
])('%s', (_name, make) => {
  it('never returns an illegal action and always ends its turn', () => {
    for (const seed of SEEDS) {
      const result = playMatch(seed, { player: make(), cpu: make() });
      expect(result.illegal).toBe(0);
      expect(result.unterminated).toBe(0);
    }
  }, SLOW_TEST_MS);

  it('does not modify the state it is given', () => {
    const state = createInitialState(3);
    const before = structuredClone(state);
    make().takeTurn(state, 'player');
    expect(state).toEqual(before);
  });

  it('plans the same turn for the same position', () => {
    const state = createInitialState(9);
    expect(make().takeTurn(state, 'player')).toEqual(make().takeTurn(state, 'player'));
  });

  it('always ends with endTurn when the game is not over', () => {
    const plan = make().takeTurn(createInitialState(5), 'player');
    expect(plan[plan.length - 1]).toEqual({ type: 'endTurn', side: 'player' });
  });
});

describe('CpuController', () => {
  it('finishes most matches against itself instead of stalling', () => {
    const results = SEEDS.map((seed) => playMatch(seed, { player: new CpuController(), cpu: new CpuController() }));
    const finished = results.filter((r) => r.winner !== null).length;
    expect(finished).toBeGreaterThanOrEqual(Math.floor(SEEDS.length * 0.8));
  }, SLOW_TEST_MS);

  it('beats the simple CPU more often than it loses', () => {
    let scoringWins = 0;
    let simpleWins = 0;

    for (const seed of SEEDS) {
      // Swap sides every other seed: the player always moves first.
      const scoringIsPlayer = seed % 2 === 0;
      const scoringSide: Side = scoringIsPlayer ? 'player' : 'cpu';
      const result = playMatch(seed, {
        player: scoringIsPlayer ? new CpuController() : new SimpleCpuController(),
        cpu: scoringIsPlayer ? new SimpleCpuController() : new CpuController(),
      });
      if (result.winner === scoringSide) scoringWins++;
      else if (result.winner !== null) simpleWins++;
    }

    expect(scoringWins).toBeGreaterThan(simpleWins);
  }, SLOW_TEST_MS);

  it('explains every action it plays in lastPlan', () => {
    const cpu = new CpuController();
    const plan = cpu.takeTurn(createInitialState(1), 'player');
    expect(cpu.lastPlan.length).toBe(plan.length - 1); // everything except the final endTurn
    for (const entry of cpu.lastPlan) expect(entry.note.length).toBeGreaterThan(0);
  });

  it('can have its weights overridden', () => {
    const cautious = new CpuController({ advancePerTile: 0 });
    const plan = cautious.takeTurn(createInitialState(1), 'player');
    expect(plan.some((a) => a.type === 'move' || a.type === 'overwatch' || a.type === 'endTurn')).toBe(true);
  });
});