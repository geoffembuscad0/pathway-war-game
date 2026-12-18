/**
 * SimpleCpuController.ts
 *
 * Stage 1 of the CPU: "move toward and shoot the nearest enemy".
 *
 * For each unit, in id order, until it has nothing useful left to do:
 *   1. If it can shoot something, shoot the weakest visible enemy.
 *   2. Otherwise walk to the reachable tile that is closest to the nearest enemy
 *      (cover wins ties). If no tile gets it any closer, it stops.
 * Then end the phase.
 *
 * It never uses overwatch and never worries about danger. It exists to test the
 * game loop end to end and as an easy opponent; CpuController.ts is the real one.
 */

import { getShootTargets } from '../Combat';
import { getTile, getUnit, unitsOf } from '../GameState';
import { distance } from '../Grid';
import { findPath, getReachableTiles } from '../Pathfinding';
import type { Action, Controller, GameState, Pos, Side, Unit } from '../types';
import { WorkingTurn, nearestEnemyDistance } from './helpers';

/** More than any unit can do in one turn (4 AP), so the loop always ends. */
const MAX_STEPS_PER_UNIT = 8;

export class SimpleCpuController implements Controller {
  takeTurn(state: Readonly<GameState>, side: Side): Action[] {
    const turn = new WorkingTurn(state, side);

    for (const id of unitsOf(state, side).map((u) => u.id)) {
      for (let step = 0; step < MAX_STEPS_PER_UNIT; step++) {
        if (turn.over) break;
        const unit = getUnit(turn.state, id);
        if (!unit) break; // it was killed by an overwatch reaction

        const targets = getShootTargets(turn.state, id);
        if (targets.length > 0) {
          const target = weakest(targets, unit);
          if (!turn.try({ type: 'shoot', unitId: id, targetId: target.id })) break;
          continue;
        }

        const path = pathTowardEnemy(turn.state, unit);
        if (!path || !turn.try({ type: 'move', unitId: id, path })) break;
      }
    }

    return turn.finish();
  }
}

/** Lowest HP first; the nearest one if tied. */
function weakest(targets: Unit[], shooter: Unit): Unit {
  return [...targets].sort(
    (a, b) => a.hp - b.hp || distance(shooter.pos, a.pos) - distance(shooter.pos, b.pos)
  )[0];
}

/** The path to the reachable tile closest to the nearest enemy, or null if nothing gets closer. */
function pathTowardEnemy(state: Readonly<GameState>, unit: Unit): Pos[] | null {
  const here = nearestEnemyDistance(state, unit.pos, unit.side);
  let best: { pos: Pos; score: number } | null = null;

  for (const [key, cost] of getReachableTiles(state, unit.id)) {
    const [x, y] = key.split(',').map(Number);
    const pos = { x, y };
    const gap = nearestEnemyDistance(state, pos, unit.side);
    if (gap >= here) continue; // not any closer

    const score = gap * 10 - (getTile(state, pos) === 'cover' ? 3 : 0) + cost * 0.1;
    if (!best || score < best.score) best = { pos, score };
  }

  return best ? findPath(state, unit.id, best.pos) : null;
}