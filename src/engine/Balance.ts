import type { Role, UnitStats } from './types';

/**
 * Every tunable gameplay number lives in this file.
 * To rebalance the game, change values here and nowhere else.
 */

/** Base stats per unit role. */
export const UNIT_STATS: Readonly<Record<Role, Readonly<UnitStats>>> = {
  rifleman: {
    maxHp: 10,
    maxAp: 4,
    accuracy: 70, // percent
    damage: 3,
    sightRange: 8, // tiles
    bestRange: 5, // tiles; accuracy drops beyond this
  },
  sniper: {
    maxHp: 8,
    maxAp: 4,
    accuracy: 85,
    damage: 6,
    sightRange: 12,
    bestRange: 10,
  },
};

/** Action point costs. Movement cost comes from the terrain table in Grid.ts. */
export const ACTION_COST = {
  shoot: 2,
  overwatch: 2,
} as const;

/** Hit-chance tuning. The cover penalty comes from the terrain table in Grid.ts. */
export const HIT_CHANCE = {
  min: 5, // a shot is never impossible
  max: 95, // a shot is never guaranteed
  rangePenaltyPerTile: 5, // per tile beyond the shooter's best range
  reactionPenalty: 10, // applied to overwatch reaction shots
} as const;
/**
 * Weights for the scoring CPU (engine/ai/CpuController.ts).
 * Scores are in arbitrary "worth" points: one expected damage point is worth
 * `damage` points, everything else is measured against that.
 */
export const CPU_AI = {
  // --- Shooting -------------------------------------------------------------
  damage: 10, // per point of expected damage (hit chance x damage)
  kill: 40, // bonus x hit chance, when the shot would finish the target
  wounded: 6, // bonus x how hurt the target already is (focus fire)
  sniperTarget: 8, // snipers are the most dangerous enemy

  // --- Moving ---------------------------------------------------------------
  advancePerTile: 3, // per tile closer to the nearest enemy
  cover: 3, // for ending on cover (or leaving it, negative)
  exposure: 4, // per point of expected damage the enemy could do to the new tile, less than now
  reaction: 10, // per point of expected damage from enemy overwatch along the path
  opportunity: 0.6, // share of a shot's worth that "I could shoot from there" adds to a move

  // --- Overwatch (the fallback when there is nothing safe to do) -------------
  overwatchBase: 4,
  overwatchCover: 2, // extra when the unit already stands on cover
  overwatchRange: 4, // only worth it when an enemy is within sight range + this many tiles

  // --- Choosing -------------------------------------------------------------
  minUseful: 0.5, // candidates scoring below this are not worth an action
  variety: 0.2, // chance to take the runner-up instead of the best candidate
  varietyRange: 0.7, // ...but only if it scores at least this share of the best

  // --- Anti-stalemate ---------------------------------------------------------
  impatientAfterTurn: 6, // from this turn on the CPU gets bolder
  impatiencePerTurn: 0.25, // extra advance weight per turn after that

  /** Hard stop so a bug can never loop forever. */
  maxStepsPerTurn: 64,
} as const;