import type { Pos, Role, TileType } from './types';

/**
 * Terrain rules in one place, so the pathfinder, line of sight and
 * hit-chance code all read from the same table.
 */
export const TERRAIN: Record<
  TileType,
  { moveCost: number; blocksSight: boolean; coverPenalty: number }
> = {
  open: { moveCost: 1, blocksSight: false, coverPenalty: 0 },
  cover: { moveCost: 2, blocksSight: false, coverPenalty: 25 },
  wall: { moveCost: Infinity, blocksSight: true, coverPenalty: 0 },
};

/** ASCII legend used by map layouts. Spawn markers are open tiles. */
const CHAR_TO_TILE: Record<string, TileType> = {
  '.': 'open',
  c: 'cover',
  '#': 'wall',
  P: 'open',
  E: 'open',
};

export interface MapDefinition {
  name: string;
  /** One string per row (y), one character per column (x). */
  layout: string[];
  /** Roles assigned to spawn markers in scan order (top-to-bottom, left-to-right). */
  playerRoles: Role[];
  cpuRoles: Role[];
}

export interface Spawn {
  pos: Pos;
  role: Role;
}

export interface ParsedMap {
  name: string;
  width: number;
  height: number;
  tiles: TileType[][]; // tiles[y][x]
  playerSpawns: Spawn[];
  cpuSpawns: Spawn[];
}

export const DIRS4: readonly Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export const posKey = (p: Pos): string => `${p.x},${p.y}`;
export const samePos = (a: Pos, b: Pos): boolean => a.x === b.x && a.y === b.y;

/** Chebyshev distance, used for range checks. */
export const distance = (a: Pos, b: Pos): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function inBounds(tiles: TileType[][], p: Pos): boolean {
  return p.y >= 0 && p.y < tiles.length && p.x >= 0 && p.x < tiles[0].length;
}

export function tileAt(tiles: TileType[][], p: Pos): TileType {
  return tiles[p.y][p.x];
}

/** In-bounds, non-wall neighbours (4-direction). Unit occupancy is checked elsewhere. */
export function neighbors4(tiles: TileType[][], p: Pos): Pos[] {
  const out: Pos[] = [];
  for (const d of DIRS4) {
    const n = { x: p.x + d.x, y: p.y + d.y };
    if (inBounds(tiles, n) && tileAt(tiles, n) !== 'wall') out.push(n);
  }
  return out;
}

/**
 * Turns an ASCII definition into tiles and spawn lists.
 * Throws on malformed maps so mistakes show up immediately in dev and tests.
 */
export function parseMap(def: MapDefinition): ParsedMap {
  const height = def.layout.length;
  if (height === 0) throw new Error(`Map "${def.name}" has no rows`);
  const width = def.layout[0].length;

  const tiles: TileType[][] = [];
  const playerPositions: Pos[] = [];
  const cpuPositions: Pos[] = [];

  def.layout.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`Map "${def.name}" row ${y} has length ${row.length}, expected ${width}`);
    }
    const tileRow: TileType[] = [];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      const tile = CHAR_TO_TILE[ch];
      if (!tile) throw new Error(`Map "${def.name}" has unknown character "${ch}" at (${x}, ${y})`);
      tileRow.push(tile);
      if (ch === 'P') playerPositions.push({ x, y });
      if (ch === 'E') cpuPositions.push({ x, y });
    }
    tiles.push(tileRow);
  });

  if (playerPositions.length !== def.playerRoles.length) {
    throw new Error(
      `Map "${def.name}" has ${playerPositions.length} player spawns but ${def.playerRoles.length} roles`
    );
  }
  if (cpuPositions.length !== def.cpuRoles.length) {
    throw new Error(
      `Map "${def.name}" has ${cpuPositions.length} CPU spawns but ${def.cpuRoles.length} roles`
    );
  }

  const parsed: ParsedMap = {
    name: def.name,
    width,
    height,
    tiles,
    playerSpawns: playerPositions.map((pos, i) => ({ pos, role: def.playerRoles[i] })),
    cpuSpawns: cpuPositions.map((pos, i) => ({ pos, role: def.cpuRoles[i] })),
  };

  assertSpawnsConnected(parsed);
  return parsed;
}

/** Flood fill from the first spawn; every spawn must be reachable ignoring units. */
function assertSpawnsConnected(map: ParsedMap): void {
  const all = [...map.playerSpawns, ...map.cpuSpawns].map((s) => s.pos);
  const seen = new Set<string>([posKey(all[0])]);
  const queue: Pos[] = [all[0]];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const n of neighbors4(map.tiles, cur)) {
      const k = posKey(n);
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }

  for (const p of all) {
    if (!seen.has(posKey(p))) {
      throw new Error(`Map "${map.name}": spawn at (${p.x}, ${p.y}) is cut off by walls`);
    }
  }
}