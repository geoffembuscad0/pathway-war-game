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