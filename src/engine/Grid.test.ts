import { describe, expect, it } from 'vitest';
import { distance, neighbors4, parseMap, TERRAIN } from './Grid';
import { skirmish01 } from './maps/skirmish01';

describe('skirmish01 map', () => {
  const map = parseMap(skirmish01);

  it('is 16 x 12', () => {
    expect(map.width).toBe(16);
    expect(map.height).toBe(12);
    expect(map.tiles).toHaveLength(12);
    map.tiles.forEach((row) => expect(row).toHaveLength(16));
  });

  it('has 4 spawns per side, one sniper each', () => {
    expect(map.playerSpawns).toHaveLength(4);
    expect(map.cpuSpawns).toHaveLength(4);
    expect(map.playerSpawns.filter((s) => s.role === 'sniper')).toHaveLength(1);
    expect(map.cpuSpawns.filter((s) => s.role === 'sniper')).toHaveLength(1);
  });

  it('is mirrored left-to-right', () => {
    skirmish01.layout.forEach((row) => {
      const mirrored = [...row]
        .reverse()
        .map((ch) => (ch === 'P' ? 'E' : ch === 'E' ? 'P' : ch))
        .join('');
      expect(mirrored).toBe(row);
    });
  });

  it('places player spawns on the left half and CPU spawns on the right', () => {
    map.playerSpawns.forEach((s) => expect(s.pos.x).toBeLessThan(8));
    map.cpuSpawns.forEach((s) => expect(s.pos.x).toBeGreaterThanOrEqual(8));
  });
});

describe('grid helpers', () => {
  const map = parseMap(skirmish01);

  it('neighbors4 excludes walls and out-of-bounds tiles', () => {
    // (0, 0) is a corner: only right and down are valid
    expect(neighbors4(map.tiles, { x: 0, y: 0 })).toHaveLength(2);
    // (6, 2) is a wall; (6, 3) sits below it, so (6, 2) must not appear
    const n = neighbors4(map.tiles, { x: 6, y: 3 });
    expect(n.some((p) => p.x === 6 && p.y === 2)).toBe(false);
  });

  it('uses Chebyshev distance', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(4);
  });

  it('terrain table matches the spec', () => {
    expect(TERRAIN.open.moveCost).toBe(1);
    expect(TERRAIN.cover.moveCost).toBe(2);
    expect(TERRAIN.cover.coverPenalty).toBe(25);
    expect(TERRAIN.wall.blocksSight).toBe(true);
  });
});

describe('parseMap validation', () => {
  it('rejects uneven rows', () => {
    expect(() =>
      parseMap({ name: 'bad', layout: ['..', '...'], playerRoles: [], cpuRoles: [] })
    ).toThrow(/row 1/);
  });

  it('rejects unknown characters', () => {
    expect(() =>
      parseMap({ name: 'bad', layout: ['.x'], playerRoles: [], cpuRoles: [] })
    ).toThrow(/unknown character/);
  });

  it('rejects spawns sealed off by walls', () => {
    expect(() =>
      parseMap({
        name: 'sealed',
        layout: ['P#E'],
        playerRoles: ['rifleman'],
        cpuRoles: ['rifleman'],
      })
    ).toThrow(/cut off/);
  });
});