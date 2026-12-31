/**
 * rules.ts
 *
 * The text of the How to Play slideshow. Every number is read from the engine
 * (Balance.ts and the terrain table in Grid.ts), so if you rebalance the game
 * the rules page updates itself. Pure data: no React, no Pixi, no browser APIs.
 *
 * It runs inside a Server Component (app/how-to-play/page.tsx) and the result
 * is passed to the client slideshow as plain, serialisable props.
 */

import { ACTION_COST, HIT_CHANCE, UNIT_STATS } from '@/engine/Balance';
import { TERRAIN } from '@/engine/Grid';
import type { UnitStats } from '@/engine/types';

export interface Fact {
  label: string;
  value: string;
}

export interface SlideTable {
  caption: string;
  head: string[];
  rows: string[][];
}

export interface Slide {
  /** Stable id, used for keys and aria labels. */
  id: string;
  title: string;
  lead: string;
  facts?: Fact[];
  table?: SlideTable;
  note?: string;
  /** Show the "Start skirmish" call to action on this slide. */
  cta?: boolean;
}

const CONTROLS: string[][] = [
  ['Move the cursor', 'W A S D or arrow keys', 'D-pad (hold to repeat), or tap the board'],
  ['Act: select, move, shoot', 'L, Enter, Space or click', 'ACT button, or tap twice on the board'],
  ['Back', 'K, Esc or right-click', 'BACK button, or a two-finger tap'],
  ['Overwatch', 'I or O', 'WATCH button'],
  ['Next unit', 'J or E (Q for the previous one)', 'NEXT button'],
  ['Pick a unit directly', '1 to 4', 'Tap a squad button'],
  ['End turn', 'T', 'END TURN button'],
  ['Zoom', 'Wheel or + / -', 'Pinch, or the \u2212 / + buttons'],
  ['Reset the camera', 'R or 0', 'VIEW button'],
  ['Pan', 'Drag (the camera also follows the cursor)', 'Drag with one or two fingers'],
  ['Inspect', 'Hover', 'Long-press'],
];

function statRow(name: string, s: Readonly<UnitStats>): string[] {
  return [
    name,
    String(s.maxHp),
    `${s.accuracy}%`,
    String(s.damage),
    `${s.sightRange} tiles`,
    `${s.bestRange} tiles`,
  ];
}

export function buildSlides(): Slide[] {
  const rifleman = UNIT_STATS.rifleman;
  const sniper = UNIT_STATS.sniper;

  return [
    {
      id: 'goal',
      title: 'Wipe out the enemy squad',
      lead: 'You and the CPU take turns. Eliminate every enemy unit before they eliminate yours.',
      facts: [
        { label: 'Squads', value: 'Each side has 3 Riflemen and 1 Sniper' },
        { label: 'First move', value: 'You play first' },
        { label: 'You win when', value: 'No enemy units are left' },
        { label: 'You lose when', value: 'None of your units are left' },
      ],
    },
    {
      id: 'squad',
      title: 'Know your squad',
      lead: 'Riflemen hold the front. The Sniper hits hard from far away but breaks easily.',
      table: {
        caption: 'Unit stats',
        head: ['Unit', 'HP', 'Accuracy', 'Damage', 'Sight', 'Best range'],
        rows: [statRow('Rifleman', rifleman), statRow('Sniper', sniper)],
      },
      note: 'Accuracy drops for every tile you shoot beyond the unit\u2019s best range.',
    },
    {
      id: 'actions',
      title: 'Spend your action points',
      lead: `Each unit has ${rifleman.maxAp} action points (AP) per turn. Spend them in any order until the unit runs out.`,
      facts: [
        {
          label: 'Move',
          value: `${TERRAIN.open.moveCost} AP per open tile, ${TERRAIN.cover.moveCost} AP per cover tile. Up, down, left, right.`,
        },
        { label: 'Shoot', value: `${ACTION_COST.shoot} AP. You can shoot twice a turn with ${rifleman.maxAp} AP.` },
        { label: 'Overwatch', value: `${ACTION_COST.overwatch} AP. Ends that unit\u2019s turn.` },
        { label: 'End turn', value: 'Free. Hands control to the CPU.' },
      ],
      note: 'Units cannot walk through other units, friend or foe.',
    },
    {
      id: 'terrain',
      title: 'Use the terrain',
      lead: 'Cover protects the unit standing in it. Walls hide you completely.',
      table: {
        caption: 'Terrain',
        head: ['Tile', 'Movement', 'Line of sight', 'Effect'],
        rows: [
          ['Open', `${TERRAIN.open.moveCost} AP`, 'Clear', 'No bonus'],
          [
            'Cover',
            `${TERRAIN.cover.moveCost} AP`,
            'Clear',
            `Shots at you are ${TERRAIN.cover.coverPenalty}% less likely to hit`,
          ],
          ['Wall', 'Blocked', 'Blocked', 'Cannot be entered or shot through'],
        ],
      },
    },
    {
      id: 'shooting',
      title: 'Read the hit chance',
      lead: 'Hover over an enemy to see the exact chance before you commit.',
      facts: [
        { label: 'Start from', value: 'The shooter\u2019s accuracy' },
        { label: 'Range', value: `Minus ${HIT_CHANCE.rangePenaltyPerTile}% for every tile beyond best range` },
        { label: 'Cover', value: `Minus ${TERRAIN.cover.coverPenalty}% if the target is in cover` },
        { label: 'Reaction shot', value: `Minus ${HIT_CHANCE.reactionPenalty}% for an overwatch shot` },
        { label: 'Limits', value: `Never below ${HIT_CHANCE.min}%, never above ${HIT_CHANCE.max}%` },
      ],
      note: 'A hit deals the shooter\u2019s full damage. A unit at 0 HP leaves the battle.',
    },
    {
      id: 'overwatch',
      title: 'Set a trap with overwatch',
      lead: 'Use it when you do not want to advance but want to punish the enemy for doing so.',
      facts: [
        { label: 'Cost', value: `${ACTION_COST.overwatch} AP, and the unit\u2019s turn ends` },
        { label: 'Trigger', value: 'An enemy moves where the unit can see it' },
        { label: 'Result', value: `One free shot at ${HIT_CHANCE.reactionPenalty}% less accuracy, then it is spent` },
        { label: 'Timing', value: 'Fires mid-move, so the enemy can be stopped partway' },
        { label: 'Expiry', value: 'Clears at the start of your next turn' },
      ],
    },
    {
      id: 'sight',
      title: 'You can only shoot what you see',
      lead: 'A straight line between two tiles must not cross a wall, and the target must be within sight range.',
      facts: [
        { label: 'Walls', value: 'Block sight' },
        { label: 'Cover and open tiles', value: 'Do not block sight' },
        { label: 'Units', value: 'Never block sight' },
        {
          label: 'Two-way sight',
          value: `Walls hide both of you. Only range differs: a Sniper sees ${sniper.sightRange} tiles, a Rifleman ${rifleman.sightRange}`,
        },
        {
          label: 'Fog of war',
          value: 'Tiles none of your units can see are dimmed, and enemies standing there are hidden. You can switch it off in Settings',
        },
      ],
      note: 'A Sniper can spot your Riflemen from beyond their own sight range, so scout before you advance. The CPU follows the same rule and only shoots at units it can see.',
    },
    {
      id: 'controls',
      title: 'Controls',
      lead: 'Play with a keyboard and mouse, or with the on-screen console buttons on a phone.',
      table: {
        caption: 'Controls',
        head: ['Action', 'Keyboard and mouse', 'Touch'],
        rows: CONTROLS,
      },
    },
    {
      id: 'tips',
      title: 'Before you deploy',
      lead: 'Four habits that win skirmishes.',
      facts: [
        { label: 'Cover first', value: 'Move into cover before you end your turn' },
        { label: 'Sniper', value: 'Keep it back where it has clear lanes' },
        { label: 'Chokepoints', value: 'Set overwatch and let the CPU walk into it' },
        { label: 'Focus fire', value: 'Two good shots on one enemy beat single shots on two' },
      ],
      cta: true,
    },
  ];
}