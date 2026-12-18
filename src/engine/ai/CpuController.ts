/**
 * CpuController.ts
 *
 * Stage 2 of the CPU: a scored-action ("utility") AI, as in documentation.md.
 *
 * Each round it asks every unit with AP "what could you do?", scores every
 * option, and plays one of the best two. Then it looks at the new situation and
 * asks again, until nothing is worth doing, and ends the phase.
 *
 *   SHOOT a visible enemy
 *     + expected damage        (hit chance x damage)
 *     + kill bonus             (scaled by the chance to hit)
 *     + sniper / wounded bonus
 *
 *   MOVE to a reachable tile
 *     + tiles closer to the nearest enemy (walking distance, around walls)
 *     + cover gained (or lost)
 *     + danger removed         (expected damage enemies could do there, now vs then)
 *     - enemy overwatch it would walk into
 *     + "I could shoot from there" (only if it keeps the AP for a shot)
 *
 *   OVERWATCH, only when there is no shot and an enemy is close:
 *     the fallback when no advance is safe.
 *
 * Every weight lives in CPU_AI (Balance.ts). The CPU only shoots what canSee()
 * allows and plays through applyAction, so it follows the same rules you do.
 *
 * `lastPlan` keeps the score and reason of every action of the latest turn,
 * which is the quickest way to see why the CPU did something while tuning.
 */

import { ACTION_COST, CPU_AI } from '../Balance';
import { getShootTargets, hitChance } from '../Combat';
import { getTile, opponentOf, statsOf, unitsOf } from '../GameState';
import { posKey } from '../Grid';
import { findPath, getReachableTiles } from '../Pathfinding';
import { nextFloat } from '../Rng';
import type { Action, Controller, GameState, Pos, Side, Unit } from '../types';
import { canSee } from '../Visibility';
import { WorkingTurn, enemyDistanceField, nearestEnemyDistance } from './helpers';

export type CpuWeights = { -readonly [K in keyof typeof CPU_AI]: number };

/** One scored option for one unit. */
interface Candidate {
  action: Action;
  score: number;
  note: string;
}

export interface PlannedAction {
  action: Action;
  score: number;
  note: string;
}

export class CpuController implements Controller {
  /** What the latest takeTurn decided and why. For tuning and debugging only. */
  lastPlan: PlannedAction[] = [];

  private readonly w: CpuWeights;

  /** Pass a few weights to override CPU_AI, for example `new CpuController({ variety: 0 })`. */
  constructor(overrides: Partial<CpuWeights> = {}) {
    this.w = { ...CPU_AI, ...overrides };
  }

  takeTurn(state: Readonly<GameState>, side: Side): Action[] {
    const turn = new WorkingTurn(state, side);
    // Seeded from the game state, so the same position always gives the same turn,
    // and the game's own dice are left alone.
    const roll = seededRoll(state.rngSeed ^ Math.imul(state.turn, 0x9e3779b1));
    this.lastPlan = [];

    for (let step = 0; step < this.w.maxStepsPerTurn; step++) {
      if (turn.over) break;

      const ranked = this.rank(turn.state, side);
      if (ranked.length === 0) break;

      const picked = this.pick(ranked, roll);
      // An illegal candidate would be a bug, but then fall back to the next best, never loop on it.
      const played = [picked, ...ranked.filter((c) => c !== picked)].find((c) => turn.try(c.action));
      if (!played) break;

      this.lastPlan.push({ action: played.action, score: played.score, note: played.note });
    }

    return turn.finish();
  }

  // -------------------------------------------------------------------------
  // Choosing
  // -------------------------------------------------------------------------

  /** Every option of every ready unit that is worth taking, best first. */
  private rank(state: Readonly<GameState>, side: Side): Candidate[] {
    const all: Candidate[] = [];
    for (const unit of unitsOf(state, side)) {
      if (unit.ap > 0) all.push(...this.candidatesFor(state, unit));
    }
    return all.filter((c) => c.score >= this.w.minUseful).sort((a, b) => b.score - a.score);
  }

  /** Usually the best option; now and then the runner-up, if it is nearly as good. */
  private pick(ranked: Candidate[], roll: () => number): Candidate {
    const [best, second] = ranked;
    const close = second !== undefined && second.score >= best.score * this.w.varietyRange;
    return close && roll() < this.w.variety ? second : best;
  }

  // -------------------------------------------------------------------------
  // Generating and scoring options
  // -------------------------------------------------------------------------

  private candidatesFor(state: Readonly<GameState>, unit: Unit): Candidate[] {
    const w = this.w;
    const enemies = unitsOf(state, opponentOf(unit.side));
    if (enemies.length === 0) return [];

    const stats = statsOf(unit);
    const out: Candidate[] = [];

    // --- Shots -------------------------------------------------------------
    const targets = getShootTargets(state, unit.id);
    for (const target of targets) {
      const chance = hitChance(state, unit, target);
      const kills = target.hp <= stats.damage;

      let score = (chance / 100) * stats.damage * w.damage;
      if (kills) score += (chance / 100) * w.kill;
      if (target.role === 'sniper') score += w.sniperTarget;
      score += (1 - target.hp / target.maxHp) * w.wounded;

      out.push({
        action: { type: 'shoot', unitId: unit.id, targetId: target.id },
        score,
        note: `shoot ${target.id} (${chance}%${kills ? ', would kill' : ''})`,
      });
    }

    // --- Moves -------------------------------------------------------------
    const distanceNow = nearestEnemyDistance(state, unit.pos, unit.side); // straight line, for "is an enemy close?"
    const walk = enemyDistanceField(state, unit.side); // walking distance, for "how far is the fight?"
    const walkNow = walk.get(posKey(unit.pos)) ?? Infinity;
    const exposureNow = this.exposure(state, unit, unit.pos, enemies);
    const coverNow = getTile(state, unit.pos) === 'cover';
    // Bolder as the match drags on, so two careful sides cannot wait forever.
    const impatience = 1 + Math.max(0, state.turn - w.impatientAfterTurn) * w.impatiencePerTurn;
    const advance = w.advancePerTile * impatience;

    for (const [key, cost] of getReachableTiles(state, unit.id)) {
      const [x, y] = key.split(',').map(Number);
      const dest: Pos = { x, y };
      const path = findPath(state, unit.id, dest);
      if (!path) continue;

      const coverThere = getTile(state, dest) === 'cover';
      let score =
        (walkNow - (walk.get(posKey(dest)) ?? Infinity)) * advance +
        ((coverThere ? 1 : 0) - (coverNow ? 1 : 0)) * w.cover +
        (exposureNow - this.exposure(state, unit, dest, enemies)) * w.exposure -
        this.reactionRisk(state, unit, path, enemies) * w.reaction;

      // Moving only pays off as a shot if the unit keeps enough AP to take it.
      if (unit.ap - cost >= ACTION_COST.shoot) {
        score += this.opportunity(state, unit, dest, enemies) * w.damage * w.opportunity;
      }

      out.push({
        action: { type: 'move', unitId: unit.id, path },
        score,
        note: `move to ${x},${y} (${cost} AP)`,
      });
    }

    // --- Overwatch ---------------------------------------------------------
    const enemyIsNear = distanceNow <= stats.sightRange + w.overwatchRange;
    if (targets.length === 0 && enemyIsNear && unit.ap >= ACTION_COST.overwatch) {
      out.push({
        action: { type: 'overwatch', unitId: unit.id },
        score: w.overwatchBase + (coverNow ? w.overwatchCover : 0),
        note: 'overwatch',
      });
    }

    return out;
  }

  /**
   * Expected damage the enemies could do to `unit` if it stood on `pos`.
   * Uses their real hit chances, so cover and range count automatically.
   * A hurt unit is more careful.
   */
  private exposure(state: Readonly<GameState>, unit: Unit, pos: Pos, enemies: Unit[]): number {
    const there: Unit = { ...unit, pos };
    let total = 0;
    for (const enemy of enemies) {
      if (!canSee(state, enemy.pos, pos, statsOf(enemy).sightRange)) continue;
      total += (hitChance(state, enemy, there) / 100) * statsOf(enemy).damage;
    }
    return total * (2 - unit.hp / unit.maxHp);
  }

  /** Expected damage from enemy overwatch if `unit` walked this path (each watcher fires once). */
  private reactionRisk(state: Readonly<GameState>, unit: Unit, path: Pos[], enemies: Unit[]): number {
    let risk = 0;
    for (const watcher of enemies) {
      if (!watcher.overwatch) continue;
      const sight = statsOf(watcher).sightRange;
      const firstSeen = path.find((step) => canSee(state, watcher.pos, step, sight));
      if (!firstSeen) continue;
      const there: Unit = { ...unit, pos: firstSeen };
      risk += (hitChance(state, watcher, there, true) / 100) * statsOf(watcher).damage;
    }
    return risk;
  }

  /** The best expected damage `unit` could deal to anyone it could see from `dest`. */
  private opportunity(state: Readonly<GameState>, unit: Unit, dest: Pos, enemies: Unit[]): number {
    const there: Unit = { ...unit, pos: dest };
    const { sightRange, damage } = statsOf(unit);
    let best = 0;
    for (const enemy of enemies) {
      if (!canSee(state, dest, enemy.pos, sightRange)) continue;
      best = Math.max(best, (hitChance(state, there, enemy) / 100) * damage);
    }
    return best;
  }
}

/** Small deterministic random source built on the engine's seeded RNG. */
function seededRoll(seed: number): () => number {
  let current = seed | 0;
  return () => {
    const next = nextFloat(current);
    current = next.seed;
    return next.value;
  };
}