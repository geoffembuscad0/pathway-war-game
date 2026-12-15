/**
 * ParallaxBackdrop.ts
 *
 * The animated battlefield behind the How to Play slideshow, drawn with PixiJS.
 *
 * Four layers of terrain scroll sideways at different speeds as the player
 * moves from slide to slide. Far layers (the tile grid) barely move, near
 * layers (the units) move almost as fast as the slides themselves. That
 * difference in speed is the parallax. Blue squads sit on the left of the
 * world and red squads on the right, so reading the rules walks you across
 * the battlefield from your side to the enemy's.
 *
 * Plain TypeScript, no React. Browser-only: create it from a client component.
 *
 *   const backdrop = new ParallaxBackdrop(slideCount);
 *   backdrop.mount(hostElement);
 *   backdrop.setProgress(2);      // glide to slide 2 (can be called before mount finishes)
 *   backdrop.destroy();           // on unmount
 *
 * Shapes are placed with the engine's seeded RNG, so the scene looks the same
 * on every visit and every resize.
 */

import { Application, Container, Graphics } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { nextFloat } from '@/engine/Rng';

/** Same palette as globals.css. Pixi wants numeric colours. */
const COLOR = {
  field: 0x1c2620,
  ground: 0x2c382c,
  paper: 0xe4dfc8,
  brush: 0x788a4c,
  stone: 0x8d8878,
  ally: 0x62a6d8,
  enemy: 0xe0684c,
} as const;

/**
 * How much of a slide-width each layer travels per slide.
 * 1 = moves exactly with the slides. Smaller = further away.
 */
const LAYER_SPEED = { grid: 0.12, walls: 0.3, cover: 0.55, units: 0.85 } as const;

/** Higher = the glide between slides feels slower. Milliseconds. */
const GLIDE_MS = 170;

interface Layer {
  container: Container;
  speed: number;
}

export class ParallaxBackdrop {
  private readonly app = new Application();
  private layers: Layer[] = [];
  private current = 0;
  private target = 0;
  private ready = false;
  private destroyed = false;
  private reducedMotion = false;

  constructor(private readonly slideCount: number) {}

  /** Starts Pixi inside `host`. Safe to destroy() before this finishes (React Strict Mode does). */
  mount(host: HTMLElement): void {
    void this.init(host);
  }

  /** Slide index to glide towards. Fractions are fine. */
  setProgress(slideIndex: number): void {
    this.target = slideIndex;
    if (this.ready) this.app.ticker.start();
  }

  destroy(): void {
    this.destroyed = true;
    // If init() is still running it will see `destroyed` and clean up itself.
    if (this.ready) this.teardown();
  }

  // --- Setup ----------------------------------------------------------------

  private async init(host: HTMLElement): Promise<void> {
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
    this.app.canvas.style.display = 'block';
    host.appendChild(this.app.canvas);

    this.build();
    this.current = this.target; // start on the right slide, no glide on load
    this.positionLayers();

    this.app.renderer.on('resize', this.onResize);
    this.app.ticker.add(this.onTick);
    this.ready = true;
  }

  private teardown(): void {
    this.ready = false;
    this.app.ticker.remove(this.onTick);
    this.app.renderer.off('resize', this.onResize);
    this.app.destroy({ removeView: true }, { children: true });
  }

  // --- Frame loop -----------------------------------------------------------

  private readonly onTick = (ticker: Ticker): void => {
    const gap = this.target - this.current;

    if (this.reducedMotion || Math.abs(gap) < 0.0005) {
      this.current = this.target;
      this.positionLayers();
      this.app.ticker.stop(); // nothing is moving: stop drawing frames, save battery
      return;
    }

    // Exponential ease: fast at first, settling gently.
    this.current += gap * (1 - Math.exp(-ticker.deltaMS / GLIDE_MS));
    this.positionLayers();
  };

  private readonly onResize = (): void => {
    this.build();
    this.positionLayers();
    this.app.render(); // the ticker may be stopped, so draw once by hand
  };

  private positionLayers(): void {
    const viewWidth = this.app.screen.width;
    for (const layer of this.layers) {
      layer.container.x = -this.current * viewWidth * layer.speed;
    }
  }

  // --- Scene ----------------------------------------------------------------

  /** (Re)creates every layer for the current screen size. */
  private build(): void {
    for (const layer of this.layers) layer.container.destroy({ children: true });
    this.layers = [];
    this.app.stage.removeChildren();

    const { width, height } = this.app.screen;
    const tile = Math.max(36, Math.round(height / 10));
    const travel = Math.max(0, this.slideCount - 1) * width;

    const add = (speed: number, draw: (g: Graphics, layerWidth: number) => void): void => {
      const layerWidth = width + travel * speed;
      const container = new Container();
      const g = new Graphics();
      draw(g, layerWidth);
      container.addChild(g);
      this.app.stage.addChild(container);
      this.layers.push({ container, speed });
    };

    add(LAYER_SPEED.grid, (g, w) => this.drawGrid(g, w, height, tile));
    add(LAYER_SPEED.walls, (g, w) => this.drawWalls(g, w, height, tile));
    add(LAYER_SPEED.cover, (g, w) => this.drawCover(g, w, height, tile));
    add(LAYER_SPEED.units, (g, w) => this.drawUnits(g, w, height, tile));
  }

  /** The map's tile grid, faint and far away. */
  private drawGrid(g: Graphics, w: number, h: number, tile: number): void {
    for (let x = 0; x <= w; x += tile) g.moveTo(x, 0).lineTo(x, h);
    for (let y = 0; y <= h; y += tile) g.moveTo(0, y).lineTo(w, y);
    g.stroke({ width: 1, color: COLOR.ground, alpha: 0.9 });
  }

  /** Large wall blocks. */
  private drawWalls(g: Graphics, w: number, h: number, tile: number): void {
    const rand = seeded(11);
    const cols = Math.floor(w / tile);
    const rows = Math.floor(h / tile);
    const count = Math.floor(cols / 3);

    for (let i = 0; i < count; i++) {
      const x = Math.floor(rand() * cols) * tile;
      const y = Math.floor(rand() * rows) * tile;
      const size = tile * (1 + Math.floor(rand() * 2));
      g.rect(x, y, size, tile).fill({ color: COLOR.stone, alpha: 0.22 });
    }
  }

  /** Cover patches, a little closer than the walls. */
  private drawCover(g: Graphics, w: number, h: number, tile: number): void {
    const rand = seeded(23);
    const cols = Math.floor(w / tile);
    const rows = Math.floor(h / tile);
    const count = Math.floor(cols / 2);

    for (let i = 0; i < count; i++) {
      const x = Math.floor(rand() * cols) * tile;
      const y = Math.floor(rand() * rows) * tile;
      g.roundRect(x + tile * 0.1, y + tile * 0.1, tile * 0.8, tile * 0.8, tile * 0.15).fill({
        color: COLOR.brush,
        alpha: 0.32,
      });
    }
  }

  /** The nearest layer: units. Blue circles and diamonds left, red right. */
  private drawUnits(g: Graphics, w: number, h: number, tile: number): void {
    const rand = seeded(37);
    const cols = Math.floor(w / tile);
    const rows = Math.floor(h / tile);
    const count = Math.floor(cols / 2.5);

    for (let i = 0; i < count; i++) {
      const cx = (Math.floor(rand() * cols) + 0.5) * tile;
      const cy = (Math.floor(rand() * rows) + 0.5) * tile;
      const color = cx < w / 2 ? COLOR.ally : COLOR.enemy;
      const r = tile * 0.28;

      if (rand() < 0.25) {
        // Sniper: a diamond, like the landing page map.
        g.poly([cx, cy - r * 1.3, cx + r * 1.3, cy, cx, cy + r * 1.3, cx - r * 1.3, cy]).fill({
          color,
          alpha: 0.5,
        });
      } else {
        g.circle(cx, cy, r).fill({ color, alpha: 0.5 });
      }
    }
  }
}

/** Small deterministic random source built on the engine's seeded RNG. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    const roll = nextFloat(state);
    state = roll.seed;
    return roll.value;
  };
}