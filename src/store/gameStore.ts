/**
 * gameStore.ts
 *
 * The bridge between the Pixi scene and the React HUD.
 *
 *   Game (Pixi)  --onChange(snapshot)-->  store  --selectors-->  HUD components
 *   HUD buttons  --commands (send)----->  store  --bridge----->  Game.dispatch
 *
 * What the store gives the HUD that a plain `useState(snapshot)` did not:
 *
 *   - SELECTIVE RENDERING. Each HUD piece subscribes to the one value it shows.
 *     A mouse hover only changes the info line, so only the info line re-renders.
 *   - STRUCTURAL SHARING. The Game sends a fresh snapshot on every change. The
 *     store keeps the old `squad` array and unit objects when nothing about them
 *     changed, so the squad buttons stay still while the cursor moves.
 *   - ONE PLACE FOR COMMANDS. `moveCursor`, `confirm`, `endTurn`, `zoomIn` and
 *     friends all turn into the same InputIntents that keys and gestures produce,
 *     which is how the on-screen console buttons drive the game.
 *
 * One store PER MATCH SCREEN, not a global. A module-level store would be shared
 * by every request on the server and would leak state between Strict Mode mounts.
 * GameStoreProvider.tsx creates one and provides it to the HUD.
 *
 * Plain TypeScript, no React: it can be unit tested without a browser.
 * `import type` from the renderer keeps Pixi out of this file.
 */

import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { GameSnapshot, UnitInfo } from '../renderer/Game';
import type { InputIntent } from '../renderer/input/InputIntent';
import { KEY_ZOOM_FACTOR } from '../renderer/input/KeyBindings';

/** What the store needs from the running scene. `Game` satisfies it. */
export interface GameBridge {
  dispatch(intent: InputIntent): void;
  restart(): void;
}

export interface GameStoreState {
  /** Latest description of the match, or null until the scene has mounted. */
  snapshot: GameSnapshot | null;
  /** The running scene, or null when none is attached. */
  bridge: GameBridge | null;

  // --- Plumbing: called by GameCanvas, not by the HUD ----------------------
  setSnapshot: (snapshot: GameSnapshot) => void;
  attach: (bridge: GameBridge) => void;
  /** Forgets the scene and the snapshot. Call when the scene is destroyed. */
  detach: () => void;

  // --- Commands: called by the HUD -----------------------------------------
  /** Sends any intent through the same gate as keys and gestures. */
  send: (intent: InputIntent) => void;
  /** D-pad: moves the tile cursor one tile. The first press only shows the cursor. */
  moveCursor: (dx: -1 | 0 | 1, dy: -1 | 0 | 1) => void;
  /** A button: act at the cursor (select a unit, move, or shoot). */
  confirm: () => void;
  /** B button: back out of the current step. */
  cancel: () => void;
  /** Y button: select the next (1) or previous (-1) unit that can still act. */
  cycleUnit: (direction?: 1 | -1) => void;
  /** Selects your Nth unit. `index` is zero-based, like the 1 to 4 keys. */
  selectUnit: (index: number) => void;
  overwatch: () => void;
  endTurn: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetCamera: () => void;
  /** Starts a new match. Only works when nothing is animating. */
  restart: () => void;
}

export type GameStore = StoreApi<GameStoreState>;

export function createGameStore(): GameStore {
  return createStore<GameStoreState>()((set, get) => {
    const send = (intent: InputIntent): void => {
      get().bridge?.dispatch(intent);
    };

    return {
      snapshot: null,
      bridge: null,

      setSnapshot: (next) => set((state) => ({ snapshot: shareUnchanged(state.snapshot, next) })),
      attach: (bridge) => set({ bridge }),
      detach: () => set({ bridge: null, snapshot: null }),

      send,
      moveCursor: (dx, dy) => send({ type: 'moveCursor', dx, dy }),
      confirm: () => send({ type: 'confirm' }),
      cancel: () => send({ type: 'cancel' }),
      cycleUnit: (direction = 1) => send({ type: 'cycleUnit', direction }),
      selectUnit: (index) => send({ type: 'selectUnit', index }),
      overwatch: () => send({ type: 'overwatch' }),
      endTurn: () => send({ type: 'endTurn' }),
      zoomIn: () => send({ type: 'zoomBy', factor: KEY_ZOOM_FACTOR }),
      zoomOut: () => send({ type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR }),
      resetCamera: () => send({ type: 'resetCamera' }),
      restart: () => {
        get().bridge?.restart();
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Structural sharing
// ---------------------------------------------------------------------------

/**
 * Returns `next`, but reuses the previous squad array and unit objects when their
 * contents did not change. That keeps their identity stable, so components that
 * select them do not re-render for unrelated changes (hover text, previews).
 */
export function shareUnchanged(previous: GameSnapshot | null, next: GameSnapshot): GameSnapshot {
  if (!previous) return next;
  const squad = mergeSquad(previous.squad, next.squad);
  return squad === next.squad ? next : { ...next, squad };
}

function mergeSquad(previous: (UnitInfo | null)[], next: (UnitInfo | null)[]): (UnitInfo | null)[] {
  const merged = next.map((unit, i) => (i < previous.length && sameUnit(previous[i], unit) ? previous[i] : unit));
  const unchanged = merged.length === previous.length && merged.every((unit, i) => unit === previous[i]);
  return unchanged ? previous : merged;
}

function sameUnit(a: UnitInfo | null, b: UnitInfo | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.role === b.role &&
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.ap === b.ap &&
    a.maxAp === b.maxAp &&
    a.overwatch === b.overwatch
  );
}

// ---------------------------------------------------------------------------
// Selectors
//
// Each returns a primitive (or a reference that only changes when its contents
// do), so `useGameStore(selector)` re-renders only when that value changes.
// ---------------------------------------------------------------------------

export type GameSelector<T> = (state: GameStoreState) => T;

const NO_SQUAD: (UnitInfo | null)[] = [];

export const selectHasSnapshot: GameSelector<boolean> = (s) => s.snapshot !== null;
export const selectTurn: GameSelector<number> = (s) => s.snapshot?.turn ?? 1;
export const selectIsYourPhase: GameSelector<boolean> = (s) => (s.snapshot?.activeSide ?? 'player') === 'player';
export const selectPlayerLeft: GameSelector<number> = (s) => s.snapshot?.playerLeft ?? 0;
export const selectCpuLeft: GameSelector<number> = (s) => s.snapshot?.cpuLeft ?? 0;
export const selectWinner: GameSelector<GameSnapshot['winner']> = (s) => s.snapshot?.winner ?? null;
export const selectCanAct: GameSelector<boolean> = (s) => s.snapshot?.canAct ?? false;
export const selectCanOverwatch: GameSelector<boolean> = (s) => s.snapshot?.canOverwatch ?? false;
export const selectSelectedId: GameSelector<string | null> = (s) => s.snapshot?.selectedId ?? null;
export const selectSquad: GameSelector<(UnitInfo | null)[]> = (s) => s.snapshot?.squad ?? NO_SQUAD;
/** The line players read first: a preview of the highlighted action, else the instruction or error. */
export const selectStatusLine: GameSelector<string> = (s) => s.snapshot?.preview ?? s.snapshot?.message ?? '';
export const selectInfo: GameSelector<string | null> = (s) => s.snapshot?.info ?? null;