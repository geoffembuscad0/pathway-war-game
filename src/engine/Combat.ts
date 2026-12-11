/**
 * Combat.ts
 *
 * Everything about shooting. This file answers four questions:
 *
 *   1. How likely is this shot to hit?        -> hitChance (and hitChanceBreakdown)
 *   2. Who can this unit shoot right now?     -> getShootTargets
 *   3. Is this particular shot legal?         -> checkShot
 *   4. What happens when the shot is fired?   -> performShot
 *
 * The formula (see documentation.md, "Hit chance"):
 *
 *   hit% = accuracy
 *        - 5 x max(0, distance - bestRange)
 *        - (target stands on cover ? 25 : 0)
 *        - (reaction shot ? 10 : 0)
 *
 *   clamped to [5, 95] so no shot is ever impossible or guaranteed.
 *
 * Normal shots cost AP. Reaction shots (fired by a unit on overwatch while an
 * enemy moves) cost nothing, but they use up the overwatch.
 *
 * This file never decides whose turn it is and never ends the game. Turn
 * order and win detection belong to applyAction and TurnManager, which call
 * performShot and then look at the result.
 *
 * All numbers come from Balance.ts and the terrain table in Grid.ts.
 */

import { ACTION_COST, HIT_CHANCE } from './Balance';
import { getUnit, removeUnit, requireUnit, setRngSeed, statsOf, updateUnit } from './GameState';
import { TERRAIN, distance, tileAt } from './Grid';
import { rollPercent } from './Rng';
import type { ActionResult, GameEvent, GameState, Unit } from './types';
import { canSee, visibleEnemiesOf } from './Visibility';

// ---------------------------------------------------------------------------
// 1. Hit chance
// ---------------------------------------------------------------------------

/** Every part of a hit chance, so the HUD can explain the number to the player. */
export interface HitChanceBreakdown {
  /** The shooter's base accuracy. */
  accuracy: number;
  /** Lost for shooting beyond the shooter's best range. */
  rangePenalty: number;
  /** Lost because the target stands on cover. */
  coverPenalty: number;
  /** Lost because this is an overwatch reaction shot. */
  reactionPenalty: number;
  /** Accuracy minus all penalties, before clamping. Can fall outside 5-95. */
  raw: number;
  /** The final chance, clamped to the allowed range. This is what the dice use. */
  chance: number;
}

export function hitChanceBreakdown(
  state: Readonly<GameState>,
  attacker: Unit,
  target: Unit,
  reaction = false
): HitChanceBreakdown {
  const stats = statsOf(attacker);

  const tilesBeyondBestRange = Math.max(0, distance(attacker.pos, target.pos) - stats.bestRange);
  const rangePenalty = tilesBeyondBestRange * HIT_CHANCE.rangePenaltyPerTile;
  const coverPenalty = TERRAIN[tileAt(state.tiles, target.pos)].coverPenalty;
  const reactionPenalty = reaction ? HIT_CHANCE.reactionPenalty : 0;

  const raw = stats.accuracy - rangePenalty - coverPenalty - reactionPenalty;
  return {
    accuracy: stats.accuracy,
    rangePenalty,
    coverPenalty,
    reactionPenalty,
    raw,
    chance: clampHitChance(raw),
  };
}

/** The chance (0-100) that `attacker` hits `target`. Does not check visibility. */
export function hitChance(
  state: Readonly<GameState>,
  attacker: Unit,
  target: Unit,
  reaction = false
): number {
  return hitChanceBreakdown(state, attacker, target, reaction).chance;
}

/** Keeps a chance inside the allowed range (default 5-95). */
export function clampHitChance(raw: number): number {
  return Math.min(HIT_CHANCE.max, Math.max(HIT_CHANCE.min, raw));
}

/** Average damage of one shot: chance times damage. The CPU uses this to score shots. */
export function expectedDamage(
  state: Readonly<GameState>,
  attacker: Unit,
  target: Unit,
  reaction = false
): number {
  return (hitChance(state, attacker, target, reaction) / 100) * statsOf(attacker).damage;
}

// ---------------------------------------------------------------------------
// 2. Who can I shoot?
// ---------------------------------------------------------------------------

/** Enemies the unit could shoot right now: visible, and the unit has enough AP. */
export function getShootTargets(state: Readonly<GameState>, unitId: string): Unit[] {
  const unit = requireUnit(state, unitId);
  if (unit.ap < ACTION_COST.shoot) return [];
  return visibleEnemiesOf(state, unit);
}

// ---------------------------------------------------------------------------
// 3. Is this shot legal?
// ---------------------------------------------------------------------------

/**
 * Returns null when the shot is legal, or a short message explaining why not.
 * `reaction` shots need overwatch instead of AP.
 */
export function checkShot(
  state: Readonly<GameState>,
  attacker: Unit,
  target: Unit,
  reaction = false
): string | null {
  if (attacker.side === target.side) return 'Cannot shoot a friendly unit';

  if (reaction) {
    if (!attacker.overwatch) return 'Unit is not on overwatch';
  } else if (attacker.ap < ACTION_COST.shoot) {
    return 'Not enough AP to shoot';
  }

  if (!canSee(state, attacker.pos, target.pos, statsOf(attacker).sightRange)) {
    return 'Target is not visible';
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. Firing the shot
// ---------------------------------------------------------------------------

/**
 * Validates and resolves one shot, returning a new state plus the events the
 * renderer should play.
 *
 *   - Rolls the seeded dice exactly once, hit or miss, so replays stay in sync.
 *   - A normal shot spends AP. A reaction shot spends the overwatch instead.
 *   - A hit removes HP equal to the shooter's damage; at 0 HP the target dies.
 *   - An illegal shot changes nothing: the original state comes back with an
 *     `error` message and no events.
 */
export function performShot(
  state: Readonly<GameState>,
  attackerId: string,
  targetId: string,
  reaction = false
): ActionResult {
  const attacker = getUnit(state, attackerId);
  const target = getUnit(state, targetId);
  if (!attacker) return rejected(state, `Unit "${attackerId}" does not exist`);
  if (!target) return rejected(state, `Unit "${targetId}" does not exist`);

  const problem = checkShot(state, attacker, target, reaction);
  if (problem) return rejected(state, problem);

  const chance = hitChance(state, attacker, target, reaction);
  const roll = rollPercent(state.rngSeed);
  const hit = roll.value <= chance;
  const damage = hit ? statsOf(attacker).damage : 0;

  let next = setRngSeed(state, roll.seed);
  next = updateUnit(next, attackerId, reaction ? { overwatch: false } : { ap: attacker.ap - ACTION_COST.shoot });

  const events: GameEvent[] = [
    { type: 'shot', attackerId, targetId, hit, damage, chance, reaction },
  ];

  if (hit) {
    const remainingHp = target.hp - damage;
    if (remainingHp <= 0) {
      next = removeUnit(next, targetId);
      events.push({ type: 'unitDied', unitId: targetId });
    } else {
      next = updateUnit(next, targetId, { hp: remainingHp });
    }
  }

  return { state: next, events };
}

function rejected(state: Readonly<GameState>, error: string): ActionResult {
  return { state: state as GameState, events: [], error };
}