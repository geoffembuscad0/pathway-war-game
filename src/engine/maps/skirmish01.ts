import type { MapDefinition } from '../Grid';

/**
 * Legend:  .  open     c  cover     #  wall
 *          P  player spawn (open)   E  CPU spawn (open)
 *
 * The map is mirrored left-to-right so neither side has an edge.
 */
export const skirmish01: MapDefinition = {
  name: 'Skirmish 01',
  layout: [
    //  0123456789012345
    '................', // 0
    '.P..c......c..E.', // 1
    '....c.#..#.c....', // 2
    '.P.....##.....E.', // 3
    '..c.c......c.c..', // 4
    '...#...cc...#...', // 5
    '...#...cc...#...', // 6
    '..c.c......c.c..', // 7
    '.P.....##.....E.', // 8
    '....c.#..#.c....', // 9
    '.P..c......c..E.', // 10
    '................', // 11
  ],
  // Spawns are read top-to-bottom: rows 1, 3, 8, 10
  playerRoles: ['rifleman', 'sniper', 'rifleman', 'rifleman'],
  cpuRoles: ['rifleman', 'sniper', 'rifleman', 'rifleman'],
};