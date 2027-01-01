/**
 * Game.ts
 *
 * The playable PixiJS scene. It owns one match from the first frame to the
 * victory screen:
 *
 *   InputManager (keys, mouse, touch, HUD buttons)
 *     -> InputIntent
 *     -> Game picks an Action (select, move, shoot, overwatch, end turn)
 *     -> applyAction(state, action)           <- the engine, the ONLY rule keeper
 *     -> { state, events }
 *     -> Game plays the events as animations, then redraws from the new state
 *
 * Architecture rules (see documentation.md):
 *   - The engine never imports React or Pixi. This file never changes rules.
 *   - GameState is immutable. We only ever replace `this.state`.
 *   - The React HUD never touches Pixi. It reads a plain GameSnapshot through
 *     `onChange` and sends intents back with `dispatch()`.
 *
 * Layers (back to front), all inside `world`, which the camera moves and zooms:
 *   terrain -> fog -> highlights -> units -> fx
 *
 * FOG OF WAR is its own layer: a translucent dark overlay on every tile none of
 * your units can see (the terrain stays readable, it is dimmed, never black).
 * Enemy units standing in it are not drawn, and nothing the player can read or
 * click gives them away: hover text, previews and highlights all treat a hidden
 * enemy as if it were not there.
 * Text lives in `overlay`, in screen space, so it stays sharp at any zoom.
 *
 * The CPU opponent plugs in through the `controller` option. Without one, the
 * CPU simply ends its phase, which is enough to test the player's side.
 *
 * Browser-only: create it from a client component, never during server rendering.
 */

import { Application, Container, Graphics, Text } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { ACTION_COST } from '@/engine/Balance';
import { getShootTargets, hitChanceBreakdown } from '@/engine/Combat';
import { createInitialState, getUnit, statsOf, unitAt, unitsOf } from '@/engine/GameState';
import { TERRAIN, inBounds, posKey, samePos } from '@/engine/Grid';
import { findPath, getReachableTiles } from '@/engine/Pathfinding';
import { applyAction } from '@/engine/TurnManager';
import { unitsHiddenFrom, visibleTilesOf } from '@/engine/Visibility';
import type { Action, Controller, GameEvent, GameState, Pos, Role, Side, Unit } from '@/engine/types';
import type { InputIntent, InputSource } from './input/InputIntent';
import { InputManager } from './input/InputManager';
import { randomSeed } from './preload';

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

/** One tile in world units. The camera scales this to the screen. */
const TILE = 64;

/** Same palette as globals.css. Pixi wants numeric colours. */
const COLOR = {
  field: 0x1c2620,
  ground: 0x2c382c,
  paper: 0xe4dfc8,
  brush: 0x788a4c,
  brushDark: 0x5d6c3a,
  stone: 0x8d8878,
  stoneDark: 0x6b675b,
  ally: 0x62a6d8,
  enemy: 0xe0684c,
  outline: 0x14201a,
  fog: 0x0b110d,
  hpGood: 0x8fc65a,
  hpWarn: 0xe0c050,
  hpLow: 0xe0684c,
  damage: 0xf4c95d,
} as const;

/**
 * Breathing room around the board inside its screen. The controls live outside
 * the canvas (the console layout in GameCanvas.tsx), so nothing covers the board.
 */
const INSETS = { top: 8, bottom: 8, side: 8 } as const;

/** How dark the fog is. 0 = clear, 1 = black. Well below 1, so the terrain under it stays readable. */
const FOG_ALPHA = 0.55;

/** Never pan the board further than this many pixels off the screen edge. */
const PAN_MARGIN_PX = 48;

const ZOOM_MIN_OF_FIT = 0.5;
const ZOOM_MAX_OF_FIT = 5;

const MOVE_MS_PER_TILE = 110;
const CPU_ACTION_DELAY_MS = 260;

// ---------------------------------------------------------------------------
// What the React HUD sees
// ---------------------------------------------------------------------------

export interface UnitInfo {
  id: string;
  role: Role;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  overwatch: boolean;
}

/** Plain, serialisable description of the match for the HUD. */
export interface GameSnapshot {
  turn: number;
  activeSide: Side;
  winner: Side | null;
  /** True while animations or the CPU phase are running. */
  busy: boolean;
  /** True when the player may give orders right now. */
  canAct: boolean;
  selectedId: string | null;
  /** One entry per starting player unit, in slot order (keys 1 to 4). null = unit is down. */
  squad: (UnitInfo | null)[];
  playerLeft: number;
  cpuLeft: number;
  canOverwatch: boolean;
  /** The main instruction or error line. */
  message: string;
  /** What the highlighted action would do, for example "Shoot: 55% to hit". */
  preview: string | null;
  /** Details of the tile under the cursor, finger or inspect. */
  info: string | null;
}

export interface GameOptions {
  initialState: GameState;
  /** The CPU brain. Without one, the CPU ends its phase straight away. */
  controller?: Controller;
  /** Fog of war: dim what your units cannot see and hide the enemies in it. On by default. */
  fog?: boolean;
  onChange?: (snapshot: GameSnapshot) => void;
}

export interface GameSave {
  state: GameState;
  /** Starting squad order, so slots 1 to 4 stay put after a unit dies. */
  squadIds: string[];
}

export interface GameOptions {
  initialState: GameState;
  squadIds?: string[];
  // ...the rest unchanged
}

interface UnitView {
  id: string;
  side: Side;
  role: Role;
  root: Container;
  body: Graphics;
  bars: Graphics;
  /** What the bars show while an event is still being animated. */
  displayHp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  overwatch: boolean;
}


type ShotEvent = Extract<GameEvent, { type: 'shot' }>;

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export class Game {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly terrain = new Graphics();
  private readonly highlights = new Graphics();
  private readonly fogLayer = new Graphics();
  private readonly unitLayer = new Container();
  private readonly fx = new Container();
  private readonly overlay = new Container();

  private readonly controller?: Controller;
  private fog: boolean;
  private readonly onChange?: (snapshot: GameSnapshot) => void;

  private input: InputManager | null = null;
  private views = new Map<string, UnitView>();
  private chanceLabel: Text | null = null;
  private chanceAt: { pos: Pos; chance: number } | null = null;

  private state: GameState;
  private squadIds: string[];

  /** Tiles (as "x,y" keys) your units can see right now, or null when fog is off. */
  private visible: Set<string> | null = null;
  /** Enemy units standing in the fog. They are not drawn and never show up in the UI. */
  private hiddenIds = new Set<string>();
  /** The state as the player knows it: the real one with the hidden enemies left out. Used for move highlights and paths. */
  private viewState: GameState;

  private selectedId: string | null = null;
  private reachable = new Map<string, number>();
  private targets: Unit[] = [];
  private hoverTile: Pos | null = null;
  private cursorTile: Pos | null = null;
  private pendingTile: Pos | null = null;
  private inspectText: string | null = null;
  private preview: string | null = null;
  private hint = '';

  private zoom = 1;
  private userMoved = false;
  private busy = false;
  private ready = false;
  private destroyed = false;
  private reducedMotion = false;
  private fontFamily = 'sans-serif';
  private lastSnapshot = '';

  constructor(options: GameOptions) {
    this.state = options.initialState;
    this.squadIds = unitsOf(options.initialState, 'player').map((u) => u.id);
    this.controller = options.controller;
    this.fog = options.fog ?? true;
    this.viewState = options.initialState;
    this.onChange = options.onChange;
    this.squadIds = options.squadIds ?? unitsOf(options.initialState, 'player').map((u) => u.id);
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /** Starts Pixi inside `host`. Safe to destroy() before this finishes (React Strict Mode does). */
  async mount(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host,
      background: COLOR.field,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });

    if (this.destroyed) {
      this.app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.fontFamily = readFontFamily();
    this.app.canvas.style.display = 'block';
    host.appendChild(this.app.canvas);

    this.world.addChild(this.terrain, this.fogLayer, this.highlights, this.unitLayer, this.fx);
    this.app.stage.addChild(this.world, this.overlay);

    this.chanceLabel = new Text({
      text: '',
      style: {
        fill: COLOR.paper,
        fontFamily: this.fontFamily,
        fontSize: 26,
        fontWeight: '800',
        stroke: { color: COLOR.field, width: 5 },
      },
    });
    this.chanceLabel.anchor.set(0.5);
    this.chanceLabel.visible = false;
    this.overlay.addChild(this.chanceLabel);

    this.drawTerrain();
    this.syncUnits();
    this.fitCamera();

    this.input = new InputManager(this.app.canvas, (intent) => this.handle(intent));
    this.input.attach();
    this.app.renderer.on('resize', this.onResize);

    this.ready = true;
    this.updateLock();
    this.refreshSelection();
    this.refreshView();
    void this.showBanner(`Turn ${this.state.turn} \u00b7 Your phase`, COLOR.ally);
    if (!this.state.winner) {
      // A resumed match may have been left during the enemy phase.
      if (this.state.activeSide === 'cpu') void this.resumeCpuPhase();
      else void this.showBanner(`Turn ${this.state.turn} \u00b7 Your phase`, COLOR.ally);
    }
  }
  /** A copy of the match to resume from later. */
  save(): GameSave {
    return { state: this.state, squadIds: this.squadIds };
  }

  private async resumeCpuPhase(): Promise<void> {
    this.setBusy(true);
    await this.runCpuPhase();
    if (!this.destroyed) this.setBusy(false);
  }

  destroy(): void {
    this.destroyed = true;
    // If mount() is still running it sees `destroyed` and cleans up itself.
    if (this.ready) this.teardown();
  }

  private teardown(): void {
    this.ready = false;
    this.input?.destroy();
    this.input = null;
    this.app.renderer.off('resize', this.onResize);
    this.app.destroy({ removeView: true }, { children: true });
  }

  /** Starts a fresh match. Only allowed when nothing is animating (for example on the game over screen). */
  restart(): void {
    if (!this.ready || this.destroyed || this.busy) return;

    this.state = createInitialState(randomSeed());
    this.squadIds = unitsOf(this.state, 'player').map((u) => u.id);
    for (const view of this.views.values()) view.root.destroy({ children: true });
    this.views.clear();

    this.selectedId = null;
    this.hoverTile = null;
    this.cursorTile = null;
    this.pendingTile = null;
    this.inspectText = null;
    this.hint = '';

    this.syncUnits();
    this.fitCamera();
    this.updateLock();
    this.refreshSelection();
    this.refreshView();
    void this.showBanner(`Turn ${this.state.turn} \u00b7 Your phase`, COLOR.ally);
  }

  /** Sends an intent through the same gate as keys and gestures. Safe to call from HUD buttons. */
  dispatch(intent: InputIntent): void {
    this.input?.dispatch(intent);
  }

  /**
   * Turns fog of war on or off, live. Safe at any time, even before the scene has
   * started or while an animation is playing.
   */
  setFog(enabled: boolean): void {
    if (this.fog === enabled) return;
    this.fog = enabled;
    if (!this.ready || this.destroyed) return;

    this.updateVision();
    this.refreshSelection(); // move highlights depend on what the player is allowed to know
    this.refreshView();
  }

  // -------------------------------------------------------------------------
  // Intents: what the player wants
  // -------------------------------------------------------------------------

  private handle(intent: InputIntent): void {
    if (!this.ready || this.destroyed) return;

    switch (intent.type) {
      // Pointing at the board
      case 'hover':
        this.cursorTile = null;
        this.setHover(this.tileAtScreen(intent.x, intent.y));
        return;
      case 'tap': {
        const tile = this.tileAtScreen(intent.x, intent.y);
        if (tile) this.activate(tile, intent.source);
        return;
      }
      case 'inspect': {
        const tile = this.tileAtScreen(intent.x, intent.y);
        this.inspectText = tile ? this.describeTile(tile) : null;
        this.refreshView();
        return;
      }

      // Keyboard cursor
      case 'moveCursor': {
        // The first press only shows the cursor (on your selected unit, else your
        // first unit). After that each press moves it one tile, like a D-pad.
        const current = this.cursorTile ?? this.hoverTile;
        const next = current
          ? {
              x: clamp(current.x + intent.dx, 0, this.state.width - 1),
              y: clamp(current.y + intent.dy, 0, this.state.height - 1),
            }
          : this.cursorStart();
        this.cursorTile = next;
        this.inspectText = null;
        this.ensureVisible(next);
        this.setHover(next);
        return;
      }
      case 'confirm': {
        const tile = this.cursorTile ?? this.hoverTile;
        if (tile) this.activate(tile, 'mouse'); // a keyboard confirm acts at once, no preview step
        return;
      }

      // Commands
      case 'cancel':
        if (this.pendingTile) this.pendingTile = null;
        else if (this.inspectText) this.inspectText = null;
        else if (this.selectedId) this.select(null);
        this.refreshView();
        return;
      case 'cycleUnit':
        this.cycleUnit(intent.direction);
        return;
      case 'selectUnit':
        this.selectSlot(intent.index);
        return;
      case 'overwatch': {
        const unit = this.selected();
        if (!unit || !this.canAct()) {
          this.say('Select a unit first');
          return;
        }
        void this.perform({ type: 'overwatch', unitId: unit.id });
        return;
      }
      case 'endTurn':
        if (this.canAct()) void this.endPlayerTurn();
        return;

      // Camera
      case 'panBy':
        this.panBy(intent.dx, intent.dy);
        return;
      case 'zoomBy':
        this.zoomBy(intent.factor, intent.at);
        return;
      case 'resetCamera':
        this.fitCamera();
        this.refreshView();
        return;
    }
  }

  /** A click, tap or Enter on a tile: select, move or shoot depending on what is there. */
  private activate(tile: Pos, source: InputSource): void {
    this.inspectText = null;
    this.hint = '';
    if (!this.canAct()) return;

    const occupant = this.knownUnitAt(tile);

    // Your own unit: select it (tap the selected one again to deselect).
    if (occupant && occupant.side === 'player') {
      this.select(occupant.id === this.selectedId ? null : occupant.id);
      return;
    }

    const selected = this.selected();
    if (!selected) {
      this.say('Select one of your units first');
      return;
    }

    let action: Action | null = null;
    if (occupant) {
      if (this.targets.some((t) => t.id === occupant.id)) {
        action = { type: 'shoot', unitId: selected.id, targetId: occupant.id };
      } else {
        this.say(selected.ap < ACTION_COST.shoot ? 'Not enough AP to shoot' : 'That target is not visible');
        return;
      }
    } else if (this.reachable.has(posKey(tile))) {
      const path = findPath(this.viewState, selected.id, tile);
      if (path) action = { type: 'move', unitId: selected.id, path };
    } else {
      this.say('Out of reach');
      return;
    }
    if (!action) return;

    // Touch has no hover, so the first tap previews and the second tap on the same spot confirms.
    if (source === 'touch' && !(this.pendingTile && samePos(this.pendingTile, tile))) {
      this.pendingTile = tile;
      this.hint = '';
      this.refreshView();
      return;
    }

    this.pendingTile = null;
    void this.perform(action);
  }

  private select(id: string | null): void {
    this.selectedId = id;
    this.pendingTile = null;
    this.hint = '';
    this.refreshSelection();
    this.refreshView();
  }

  private selectSlot(index: number): void {
    if (!this.canAct()) return;
    const id = this.squadIds[index];
    if (!id) return;
    if (!getUnit(this.state, id)) {
      this.say('That unit is down');
      return;
    }
    this.select(id);
  }

  private cycleUnit(direction: 1 | -1): void {
    if (!this.canAct()) return;
    const ready = this.squadIds
      .map((id) => getUnit(this.state, id))
      .filter((u): u is Unit => u !== undefined && u.ap > 0);
    if (ready.length === 0) {
      this.say('No unit can act. End your turn.');
      return;
    }
    const at = ready.findIndex((u) => u.id === this.selectedId);
    const next = at === -1 ? (direction === 1 ? 0 : ready.length - 1) : (at + direction + ready.length) % ready.length;
    this.select(ready[next].id);
  }

  private setHover(tile: Pos | null): void {
    if (tile && this.hoverTile && samePos(tile, this.hoverTile)) return;
    if (!tile && !this.hoverTile) return;
    this.hoverTile = tile;
    this.refreshView();
  }

  // -------------------------------------------------------------------------
  // Running actions
  // -------------------------------------------------------------------------

  /** One player order: apply it, play what happened, then hand control back. */
  private async perform(action: Action): Promise<void> {
    this.hint = '';
    this.setBusy(true);
    await this.applyAndPlay(action);
    if (this.destroyed) return;
    this.setBusy(false);
  }

  private async endPlayerTurn(): Promise<void> {
    this.selectedId = null;
    this.hint = '';
    this.setBusy(true);
    await this.applyAndPlay({ type: 'endTurn', side: 'player' });
    if (this.destroyed) return;
    if (!this.state.winner) await this.runCpuPhase();
    if (this.destroyed) return;
    this.setBusy(false);
  }

  /** Applies one action to the engine and animates the result. Returns false if the engine refused it. */
  private async applyAndPlay(action: Action): Promise<boolean> {
    const result = applyAction(this.state, action);
    if (result.error) {
      // With fog on, "occupied" can only mean an enemy you cannot see is standing in the way.
      this.hint = this.fog && /occupied/i.test(result.error) ? 'Something is in the way' : result.error;
      return false;
    }
    this.state = result.state;
    await this.playEvents(result.events);
    if (!this.destroyed) this.syncUnits();
    return true;
  }

  /** The CPU computes its actions at once; we replay them with short pauses so the player can follow. */
  private async runCpuPhase(): Promise<void> {
    while (!this.destroyed && !this.state.winner && this.state.activeSide === 'cpu') {
      const planned = this.controller ? this.controller.takeTurn(this.state, 'cpu') : [];
      const endsTurn = planned.length > 0 && planned[planned.length - 1].type === 'endTurn';
      const actions: Action[] = endsTurn ? planned : [...planned, { type: 'endTurn', side: 'cpu' }];

      for (const action of actions) {
        await this.delay(CPU_ACTION_DELAY_MS);
        if (this.destroyed) return;
        const ok = await this.applyAndPlay(action);
        if (!ok) console.warn('The CPU returned an illegal action:', action, this.hint);
        if (this.state.winner) return;
      }

      // Safety net: if the CPU never ended its phase, end it for them (or stop if even that fails).
      if (this.state.activeSide === 'cpu' && !this.state.winner) {
        if (!(await this.applyAndPlay({ type: 'endTurn', side: 'cpu' }))) return;
      }
    }
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.pendingTile = null;
    this.updateLock();
    this.refreshSelection();
    this.refreshView();
  }

  private updateLock(): void {
    const locked = this.busy || this.state.winner !== null || this.state.activeSide !== 'player';
    this.input?.setLocked(locked);
  }

  private canAct(): boolean {
    return this.ready && !this.destroyed && !this.busy && this.state.winner === null && this.state.activeSide === 'player';
  }

  private selected(): Unit | undefined {
    return this.selectedId ? getUnit(this.state, this.selectedId) : undefined;
  }

  /** Recomputes where the selected unit can go and whom it can shoot. */
  private refreshSelection(): void {
    const unit = this.selected();
    if (!unit) {
      this.selectedId = null;
      this.reachable = new Map();
      this.targets = [];
      return;
    }
    const acting = this.canAct();
    this.reachable = acting ? getReachableTiles(this.viewState, unit.id) : new Map();
    this.targets = acting ? getShootTargets(this.state, unit.id) : [];
  }

  // -------------------------------------------------------------------------
  // Playing engine events
  // -------------------------------------------------------------------------

  private async playEvents(events: GameEvent[]): Promise<void> {
    for (const event of events) {
      if (this.destroyed) return;
      switch (event.type) {
        case 'moved':
          await this.animateMove(event.unitId, event.path);
          break;
        case 'shot':
          await this.animateShot(event);
          break;
        case 'overwatchSet': {
          const view = this.views.get(event.unitId);
          if (view) {
            view.overwatch = true;
            this.drawUnit(view);
          }
          await this.delay(150);
          break;
        }
        case 'unitDied':
          await this.animateDeath(event.unitId);
          break;
        case 'turnChanged':
          await this.showBanner(
            `Turn ${event.turn} \u00b7 ${event.side === 'player' ? 'Your phase' : 'Enemy phase'}`,
            event.side === 'player' ? COLOR.ally : COLOR.enemy
          );
          break;
        case 'gameOver':
          break; // the HUD reads the winner from the snapshot
      }
    }
  }

  private async animateMove(id: string, path: Pos[]): Promise<void> {
    const view = this.views.get(id);
    if (!view) return;

    // An enemy walking about in the fog is not shown, and its steps are not animated.
    const canHide = this.fog && view.side !== 'player';
    let previous: Pos = { x: Math.floor(view.root.x / TILE), y: Math.floor(view.root.y / TILE) };

    for (const step of path) {
      const to = tileCenter(step);
      if (canHide && !this.isTileVisible(previous) && !this.isTileVisible(step)) {
        view.root.visible = false;
        view.root.position.set(to.x, to.y);
      } else {
        view.root.visible = true;
        const from = { x: view.root.x, y: view.root.y };
        await this.tween(MOVE_MS_PER_TILE, (k) => {
          view.root.x = from.x + (to.x - from.x) * k;
          view.root.y = from.y + (to.y - from.y) * k;
        });
        if (this.destroyed) return;
      }
      previous = step;
    }
  }

  private async animateShot(event: ShotEvent): Promise<void> {
    const attacker = this.views.get(event.attackerId);
    const target = this.views.get(event.targetId);
    if (!attacker || !target) return;

    // A fight between two units you cannot see is not shown (the numbers still update quietly).
    if (!attacker.root.visible && !target.root.visible) {
      if (event.hit) target.displayHp = Math.max(0, target.displayHp - event.damage);
      return;
    }

    const from = { x: attacker.root.x, y: attacker.root.y };
    const to = { x: target.root.x, y: target.root.y };
    const color = attacker.side === 'player' ? COLOR.ally : COLOR.enemy;

    const tracer = new Graphics();
    this.fx.addChild(tracer);
    await this.tween(170, (k) => {
      tracer.clear();
      tracer.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ width: 1 + 5 * (1 - k), color, alpha: 1 - k });
      tracer.circle(from.x, from.y, TILE * 0.22 * (1 - k)).fill({ color: COLOR.paper, alpha: 1 - k });
    });
    if (this.destroyed) return;
    tracer.destroy();

    if (event.hit) {
      target.displayHp = Math.max(0, target.displayHp - event.damage);
      this.drawUnit(target);
      void this.popup(to, `-${event.damage}`, COLOR.damage);
      await this.tween(170, (k) => target.root.scale.set(1 + 0.25 * Math.sin(Math.PI * k)));
      if (!this.destroyed) target.root.scale.set(1);
    } else {
      void this.popup(to, 'MISS', COLOR.paper);
      await this.delay(260);
    }
  }

  private async animateDeath(id: string): Promise<void> {
    const view = this.views.get(id);
    if (!view) return;
    if (!view.root.visible) {
      // It died in the fog: nothing to see.
      view.root.destroy({ children: true });
      this.views.delete(id);
      return;
    }
    await this.tween(320, (k) => {
      view.root.alpha = 1 - k;
      view.root.scale.set(1 - 0.5 * k);
    });
    if (this.destroyed) return;
    view.root.destroy({ children: true });
    this.views.delete(id);
  }

  /** Floating text in screen space, so it stays crisp at every zoom level. */
  private async popup(worldPoint: { x: number; y: number }, text: string, color: number): Promise<void> {
    const label = new Text({
      text,
      style: {
        fill: color,
        fontFamily: this.fontFamily,
        fontSize: 28,
        fontWeight: '800',
        stroke: { color: COLOR.field, width: 5 },
      },
    });
    label.anchor.set(0.5);
    const start = this.worldToScreen(worldPoint.x, worldPoint.y - TILE * 0.45);
    label.position.set(start.x, start.y);
    this.overlay.addChild(label);

    await this.tween(750, (k) => {
      label.y = start.y - 34 * k;
      label.alpha = 1 - k * k;
    });
    if (!this.destroyed) label.destroy();
  }

  private async showBanner(text: string, color: number): Promise<void> {
    const banner = new Text({
      text,
      style: {
        fill: color,
        fontFamily: this.fontFamily,
        fontSize: 40,
        fontWeight: '800',
        letterSpacing: 2,
        stroke: { color: COLOR.field, width: 6 },
      },
    });
    banner.anchor.set(0.5);
    banner.position.set(this.app.screen.width / 2, this.app.screen.height * 0.34);
    banner.alpha = 0;
    this.overlay.addChild(banner);

    await this.tween(200, (k) => (banner.alpha = k));
    await this.delay(650);
    if (this.destroyed) return;
    await this.tween(250, (k) => (banner.alpha = 1 - k));
    if (!this.destroyed) banner.destroy();
  }

  // -------------------------------------------------------------------------
  // Timing helpers
  // -------------------------------------------------------------------------

  /** Runs `update(0..1)` over `ms` on Pixi's ticker. With reduced motion it jumps straight to the end. */
  private tween(ms: number, update: (progress: number) => void): Promise<void> {
    if (this.reducedMotion || ms <= 0) {
      update(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let elapsed = 0;
      const tick = (ticker: Ticker): void => {
        elapsed += ticker.deltaMS;
        const progress = Math.min(1, elapsed / ms);
        update(progress);
        if (progress >= 1) {
          this.app.ticker.remove(tick);
          resolve();
        }
      };
      this.app.ticker.add(tick);
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // -------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------

  /** The zoom at which the whole board fits between the HUD bars. */
  private fitScale(): number {
    const { width, height } = this.app.screen;
    const availableW = width - INSETS.side * 2;
    const availableH = height - INSETS.top - INSETS.bottom;
    const scale = Math.min(availableW / (this.state.width * TILE), availableH / (this.state.height * TILE));
    return clamp(scale, 0.1, 2);
  }

  private fitCamera(): void {
    const { width, height } = this.app.screen;
    const scale = this.fitScale();
    const boardW = this.state.width * TILE * scale;
    const boardH = this.state.height * TILE * scale;
    const availableH = height - INSETS.top - INSETS.bottom;

    this.zoom = scale;
    this.world.scale.set(scale);
    this.world.position.set((width - boardW) / 2, INSETS.top + (availableH - boardH) / 2);
    this.userMoved = false;
  }

  /** Where the keyboard or D-pad cursor first appears. */
  private cursorStart(): Pos {
    const selected = this.selected();
    if (selected) return { ...selected.pos };
    const first = this.squadIds.map((id) => getUnit(this.state, id)).find((u): u is Unit => u !== undefined);
    if (first) return { ...first.pos };
    return { x: Math.floor(this.state.width / 2), y: Math.floor(this.state.height / 2) };
  }

  /** Pans just enough to keep a tile (one tile of margin) on screen, so the camera follows the cursor. */
  private ensureVisible(tile: Pos): void {
    const { width, height } = this.app.screen;
    const size = TILE * this.zoom;
    const topLeft = this.worldToScreen(tile.x * TILE, tile.y * TILE);

    // Only follow on an axis where the board is bigger than the screen. When the whole
    // board is visible (the default zoom) the camera stays put.
    const boardIsWider = this.state.width * size > width;
    const boardIsTaller = this.state.height * size > height;

    let dx = 0;
    let dy = 0;
    if (boardIsWider) {
      if (topLeft.x < size) dx = size - topLeft.x;
      else if (topLeft.x + size > width - size) dx = width - size - (topLeft.x + size);
    }
    if (boardIsTaller) {
      if (topLeft.y < size) dy = size - topLeft.y;
      else if (topLeft.y + size > height - size) dy = height - size - (topLeft.y + size);
    }

    if (dx !== 0 || dy !== 0) this.panBy(dx, dy);
  }

  private panBy(dx: number, dy: number): void {
    this.world.x += dx;
    this.world.y += dy;
    this.userMoved = true;
    this.clampCamera();
    this.refreshOverlayPositions();
  }

  private zoomBy(factor: number, at?: { x: number; y: number }): void {
    const { width, height } = this.app.screen;
    const anchor = at ?? { x: width / 2, y: height / 2 };
    const fit = this.fitScale();
    const next = clamp(this.zoom * factor, fit * ZOOM_MIN_OF_FIT, fit * ZOOM_MAX_OF_FIT);
    const ratio = next / this.zoom;

    // Keep the point under the cursor or fingers where it is.
    this.world.x = anchor.x - (anchor.x - this.world.x) * ratio;
    this.world.y = anchor.y - (anchor.y - this.world.y) * ratio;
    this.zoom = next;
    this.world.scale.set(next);
    this.userMoved = true;
    this.clampCamera();
    this.refreshOverlayPositions();
  }

  private clampCamera(): void {
    const { width, height } = this.app.screen;
    const boardW = this.state.width * TILE * this.zoom;
    const boardH = this.state.height * TILE * this.zoom;
    const m = PAN_MARGIN_PX;

    this.world.x = boardW + 2 * m <= width ? (width - boardW) / 2 : clamp(this.world.x, width - boardW - m, m);
    this.world.y = boardH + 2 * m <= height ? (height - boardH) / 2 : clamp(this.world.y, height - boardH - m, m);
  }

  private readonly onResize = (): void => {
    if (this.userMoved) this.clampCamera();
    else this.fitCamera();
    this.refreshOverlayPositions();
  };

  private worldToScreen(x: number, y: number): { x: number; y: number } {
    return { x: this.world.x + x * this.zoom, y: this.world.y + y * this.zoom };
  }

  private tileAtScreen(x: number, y: number): Pos | null {
    const tile = {
      x: Math.floor((x - this.world.x) / (TILE * this.zoom)),
      y: Math.floor((y - this.world.y) / (TILE * this.zoom)),
    };
    return inBounds(this.state.tiles, tile) ? tile : null;
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  /** The static board. Drawn once; terrain never changes in the MVP. */
  private drawTerrain(): void {
    const g = this.terrain;
    g.clear();
    const { width, height, tiles } = this.state;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const px = x * TILE;
        const py = y * TILE;
        const type = tiles[y][x];

        g.rect(px, py, TILE, TILE).fill(COLOR.ground);
        if (type === 'cover') {
          g.roundRect(px + 8, py + 8, TILE - 16, TILE - 16, 10).fill(COLOR.brush);
          g.circle(px + TILE * 0.36, py + TILE * 0.4, 5).fill(COLOR.brushDark);
          g.circle(px + TILE * 0.62, py + TILE * 0.6, 6).fill(COLOR.brushDark);
        } else if (type === 'wall') {
          g.rect(px, py, TILE, TILE).fill(COLOR.stone);
          g.rect(px + 6, py + 6, TILE - 12, TILE - 12).fill({ color: COLOR.stoneDark, alpha: 0.55 });
        }
      }
    }

    for (let x = 0; x <= width; x++) g.moveTo(x * TILE, 0).lineTo(x * TILE, height * TILE);
    for (let y = 0; y <= height; y++) g.moveTo(0, y * TILE).lineTo(width * TILE, y * TILE);
    g.stroke({ width: 1, color: COLOR.field, alpha: 0.55 });

    g.rect(0, 0, width * TILE, height * TILE).stroke({ width: 4, color: COLOR.paper, alpha: 0.25 });
  }

  /** Brings the unit views in line with the engine state: create, update, remove, snap to position. */
  private syncUnits(): void {
    const alive = new Set<string>();

    for (const unit of this.state.units) {
      alive.add(unit.id);
      let view = this.views.get(unit.id);
      if (!view) view = this.createView(unit);

      const center = tileCenter(unit.pos);
      view.root.position.set(center.x, center.y);
      view.root.scale.set(1);
      view.root.alpha = 1;
      view.displayHp = unit.hp;
      view.ap = unit.ap;
      view.overwatch = unit.overwatch;
      this.drawUnit(view);
    }

    for (const [id, view] of this.views) {
      if (!alive.has(id)) {
        view.root.destroy({ children: true });
        this.views.delete(id);
      }
    }

    this.updateVision();
  }

  // -------------------------------------------------------------------------
  // Fog of war
  // -------------------------------------------------------------------------

  /** Works out what the player can see now, hides the enemies in the fog, and redraws the fog layer. */
  private updateVision(): void {
    if (!this.fog) {
      this.visible = null;
      this.hiddenIds = new Set();
      this.viewState = this.state;
      this.fogLayer.clear();
      // Fog may just have been switched off: bring back enemies it was hiding.
      for (const view of this.views.values()) view.root.visible = true;
      return;
    }

    this.visible = visibleTilesOf(this.state, 'player');
    this.hiddenIds = unitsHiddenFrom(this.state, 'player');
    this.viewState =
      this.hiddenIds.size === 0
        ? this.state
        : { ...this.state, units: this.state.units.filter((u) => !this.hiddenIds.has(u.id)) };

    for (const [id, view] of this.views) view.root.visible = !this.hiddenIds.has(id);
    this.drawFog();
  }

  /** One translucent dark square over every tile you cannot see. Dimmed, never black. */
  private drawFog(): void {
    const g = this.fogLayer;
    g.clear();
    const visible = this.visible;
    if (!visible) return;

    let fogged = 0;
    for (let y = 0; y < this.state.height; y++) {
      for (let x = 0; x < this.state.width; x++) {
        if (visible.has(`${x},${y}`)) continue;
        g.rect(x * TILE, y * TILE, TILE, TILE);
        fogged++;
      }
    }
    if (fogged > 0) g.fill({ color: COLOR.fog, alpha: FOG_ALPHA });
  }

  private isTileVisible(pos: Pos): boolean {
    return this.visible === null || this.visible.has(posKey(pos));
  }

  /** The unit on a tile as far as the player knows: an enemy in the fog does not count. */
  private knownUnitAt(pos: Pos): Unit | undefined {
    const unit = unitAt(this.state, pos);
    return unit && !this.hiddenIds.has(unit.id) ? unit : undefined;
  }

  private createView(unit: Unit): UnitView {
    const root = new Container();
    const body = new Graphics();
    const bars = new Graphics();
    root.addChild(body, bars);
    this.unitLayer.addChild(root);

    const view: UnitView = {
      id: unit.id,
      side: unit.side,
      role: unit.role,
      root,
      body,
      bars,
      displayHp: unit.hp,
      maxHp: unit.maxHp,
      ap: unit.ap,
      maxAp: unit.maxAp,
      overwatch: unit.overwatch,
    };
    this.views.set(unit.id, view);
    return view;
  }

  /** Body shape, overwatch ring, HP bar and (for your units) AP pips. */
  private drawUnit(view: UnitView): void {
    const color = view.side === 'player' ? COLOR.ally : COLOR.enemy;
    const r = TILE * 0.3;

    const body = view.body;
    body.clear();
    if (view.role === 'sniper') {
      // A diamond, the same as on the landing page map.
      body
        .poly([0, -r * 1.3, r * 1.3, 0, 0, r * 1.3, -r * 1.3, 0])
        .fill(color)
        .stroke({ width: 3, color: COLOR.outline });
    } else {
      body.circle(0, 0, r).fill(color).stroke({ width: 3, color: COLOR.outline });
    }
    if (view.overwatch) body.circle(0, 0, TILE * 0.43).stroke({ width: 3, color: COLOR.paper, alpha: 0.9 });

    const bars = view.bars;
    bars.clear();
    const w = TILE * 0.7;
    const x = -w / 2;
    const fraction = view.maxHp > 0 ? view.displayHp / view.maxHp : 0;
    const hpColor = fraction > 0.5 ? COLOR.hpGood : fraction > 0.25 ? COLOR.hpWarn : COLOR.hpLow;
    bars.rect(x, -TILE * 0.47, w, 6).fill({ color: 0x000000, alpha: 0.6 });
    bars.rect(x, -TILE * 0.47, w * fraction, 6).fill(hpColor);

    if (view.side === 'player') {
      const pip = w / view.maxAp;
      for (let i = 0; i < view.maxAp; i++) {
        bars
          .rect(x + i * pip, TILE * 0.38, pip - 2, 5)
          .fill({ color: COLOR.paper, alpha: i < view.ap ? 0.95 : 0.25 });
      }
    }
  }

  /** Reachable tiles, targets, the selection ring, the move path and the cursor outline. */
  private drawHighlights(): void {
    const g = this.highlights;
    g.clear();
    if (!this.ready) return;

    const acting = this.canAct();
    const selected = this.selected();

    if (acting && selected) {
      for (const key of this.reachable.keys()) {
        const [x, y] = key.split(',').map(Number);
        g.rect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6).fill({ color: COLOR.ally, alpha: 0.2 });
      }
      for (const target of this.targets) {
        g.rect(target.pos.x * TILE + 3, target.pos.y * TILE + 3, TILE - 6, TILE - 6)
          .fill({ color: COLOR.enemy, alpha: 0.25 })
          .stroke({ width: 3, color: COLOR.enemy, alpha: 0.9 });
      }
      g.rect(selected.pos.x * TILE + 2, selected.pos.y * TILE + 2, TILE - 4, TILE - 4).stroke({
        width: 4,
        color: COLOR.paper,
      });
    }

    const focus = this.pendingTile ?? this.hoverTile;
    if (!focus) return;

    if (acting && selected && !this.knownUnitAt(focus) && this.reachable.has(posKey(focus))) {
      const path = findPath(this.viewState, selected.id, focus);
      if (path && path.length > 0) {
        const start = tileCenter(selected.pos);
        g.moveTo(start.x, start.y);
        for (const step of path) {
          const c = tileCenter(step);
          g.lineTo(c.x, c.y);
        }
        g.stroke({ width: 6, color: COLOR.paper, alpha: 0.85, cap: 'round', join: 'round' });
        const end = tileCenter(path[path.length - 1]);
        g.circle(end.x, end.y, 9).fill(COLOR.paper);
      }
    }

    g.rect(focus.x * TILE + 1, focus.y * TILE + 1, TILE - 2, TILE - 2).stroke({
      width: 3,
      color: COLOR.paper,
      alpha: 0.9,
    });
  }

  /** What the highlighted action would do, plus the hit-chance label above a target. */
  private updatePreview(): void {
    this.preview = null;
    this.chanceAt = null;

    const focus = this.pendingTile ?? this.hoverTile;
    const selected = this.selected();

    if (focus && selected && this.canAct()) {
      const occupant = this.knownUnitAt(focus);

      if (occupant && occupant.side !== selected.side) {
        if (this.targets.some((t) => t.id === occupant.id)) {
          const b = hitChanceBreakdown(this.state, selected, occupant);
          const parts = [`accuracy ${b.accuracy}`];
          if (b.rangePenalty) parts.push(`range -${b.rangePenalty}`);
          if (b.coverPenalty) parts.push(`cover -${b.coverPenalty}`);
          this.preview = `Shoot: ${b.chance}% to hit for ${statsOf(selected).damage} damage (${parts.join(', ')})`;
          this.chanceAt = { pos: occupant.pos, chance: b.chance };
        } else {
          this.preview = selected.ap < ACTION_COST.shoot ? 'Not enough AP to shoot' : 'Cannot shoot: target is not visible';
        }
      } else if (!occupant) {
        const cost = this.reachable.get(posKey(focus));
        if (cost !== undefined) this.preview = `Move here: ${cost} AP`;
      }

      if (this.preview && this.pendingTile) this.preview += '. Tap again to confirm.';
    }
  }

  private refreshOverlayPositions(): void {
    const label = this.chanceLabel;
    if (!label) return;
    if (!this.chanceAt) {
      label.visible = false;
      return;
    }
    const c = tileCenter(this.chanceAt.pos);
    const p = this.worldToScreen(c.x, c.y - TILE * 0.72);
    label.text = `${this.chanceAt.chance}%`;
    label.position.set(p.x, p.y);
    label.visible = true;
  }

  /** Recompute everything derived from selection and hover, redraw, and tell the HUD. */
  private refreshView(): void {
    if (!this.ready || this.destroyed) return;
    this.updatePreview();
    this.drawHighlights();
    this.refreshOverlayPositions();
    this.emit();
  }

  // -------------------------------------------------------------------------
  // HUD bridge
  // -------------------------------------------------------------------------

  private say(message: string): void {
    this.hint = message;
    this.emit();
  }

  private describeTile(pos: Pos): string {
    const unit = this.knownUnitAt(pos);
    if (unit) {
      const stats = statsOf(unit);
      const owner = unit.side === 'player' ? 'Your' : 'Enemy';
      const watch = unit.overwatch ? ', on overwatch' : '';
      return `${owner} ${unit.role}: HP ${unit.hp}/${unit.maxHp}, AP ${unit.ap}/${unit.maxAp}, accuracy ${stats.accuracy}%, damage ${stats.damage}${watch}`;
    }
    const terrain = ((): string => {
      switch (this.state.tiles[pos.y][pos.x]) {
        case 'cover':
          return `Cover: costs ${TERRAIN.cover.moveCost} AP to enter, shots at it are ${TERRAIN.cover.coverPenalty}% less likely to hit`;
        case 'wall':
          return 'Wall: blocks movement and line of sight';
        default:
          return 'Open ground';
      }
    })();
    return this.isTileVisible(pos) ? terrain : `${terrain} (out of sight)`;
  }

  private defaultMessage(): string {
    const s = this.state;
    if (s.winner) return s.winner === 'player' ? 'Victory. The enemy squad is wiped out.' : 'Defeat. Your squad is down.';
    if (s.activeSide === 'cpu' || this.busy) return 'Enemy phase\u2026';
    const unit = this.selected();
    if (!unit) return 'Select a unit: tap it, or move the cursor onto it and press ACT';
    if (unit.ap === 0) return 'This unit has no AP left';
    return 'Aim at a blue tile to move, or a red target to shoot, then press ACT';
  }

  private snapshot(): GameSnapshot {
    const s = this.state;
    const selected = this.selected();
    const focus = this.cursorTile ?? this.hoverTile;

    return {
      turn: s.turn,
      activeSide: s.activeSide,
      winner: s.winner,
      busy: this.busy,
      canAct: this.canAct(),
      selectedId: this.selectedId,
      squad: this.squadIds.map((id) => {
        const u = getUnit(s, id);
        return u
          ? { id: u.id, role: u.role, hp: u.hp, maxHp: u.maxHp, ap: u.ap, maxAp: u.maxAp, overwatch: u.overwatch }
          : null;
      }),
      playerLeft: unitsOf(s, 'player').length,
      cpuLeft: unitsOf(s, 'cpu').length,
      canOverwatch: !!selected && this.canAct() && selected.ap >= ACTION_COST.overwatch,
      message: this.hint || this.defaultMessage(),
      preview: this.preview,
      info: this.inspectText ?? (focus ? this.describeTile(focus) : null),
    };
  }

  /** Tells the HUD, but only when something it shows has actually changed. */
  private emit(): void {
    if (this.destroyed || !this.onChange) return;
    const snapshot = this.snapshot();
    const serialised = JSON.stringify(snapshot);
    if (serialised === this.lastSnapshot) return;
    this.lastSnapshot = serialised;
    this.onChange(snapshot);
  }
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function tileCenter(pos: Pos): { x: number; y: number } {
  return { x: (pos.x + 0.5) * TILE, y: (pos.y + 0.5) * TILE };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** next/font hides the real family name behind a CSS variable; read it so Pixi text matches the HUD. */
function readFontFamily(): string {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-saira').trim();
  return family ? `${family}, sans-serif` : 'sans-serif';
}