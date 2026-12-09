export type Side = 'player' | 'cpu';
export type TileType = 'open' | 'cover' | 'wall';
export type Role = 'rifleman' | 'sniper';

export interface Pos {
  x: number;
  y: number;
}

export interface Unit {
  id: string;
  side: Side;
  role: Role;
  pos: Pos;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  overwatch: boolean;
}

export interface UnitStats {
  maxHp: number;
  maxAp: number;
  accuracy: number;   // 0-100
  damage: number;
  sightRange: number;
  bestRange: number;
}

export type Action =
  | { type: 'move'; unitId: string; path: Pos[] }   // path excludes the start tile
  | { type: 'shoot'; unitId: string; targetId: string }
  | { type: 'overwatch'; unitId: string }
  | { type: 'endTurn'; side: Side };

// Events are what the renderer animates after the engine applies an action
export type GameEvent =
  | { type: 'moved'; unitId: string; path: Pos[] }
  | { type: 'shot'; attackerId: string; targetId: string; hit: boolean; damage: number; chance: number; reaction: boolean }
  | { type: 'overwatchSet'; unitId: string }
  | { type: 'unitDied'; unitId: string }
  | { type: 'turnChanged'; side: Side; turn: number }
  | { type: 'gameOver'; winner: Side };

export interface GameState {
  width: number;
  height: number;
  tiles: TileType[][];       // tiles[y][x]
  units: Unit[];
  activeSide: Side;
  turn: number;
  rngSeed: number;
  winner: Side | null;
}

export interface ActionResult {
  state: GameState;          // new state (engine treats state as immutable)
  events: GameEvent[];
  error?: string;            // set when the action was illegal
}

export interface Controller {
  takeTurn(state: Readonly<GameState>, side: Side): Action[];
}