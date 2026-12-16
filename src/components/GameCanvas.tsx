'use client';

import { useEffect, useRef } from 'react';
import { Application, Graphics } from 'pixi.js';
import type { GameState } from '@/engine/types';

export interface GameCanvasProps {
  /** Built by the preloader, so the board can draw on the very first frame. */
  initialState: GameState;
}

const COLOR = {
  open: 0x2c382c,
  cover: 0x788a4c,
  wall: 0x8d8878,
  ally: 0x62a6d8,
  enemy: 0xe0684c,
} as const;

/**
 * TEMPORARY. Draws the starting board with Pixi so /play works end to end.
 * Replace the body with the real scene from renderer/Game.ts (camera, input,
 * highlights, HUD); keep the `initialState` prop and the default export, which
 * PlayClient relies on.
 */
export default function GameCanvas({ initialState }: GameCanvasProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;

    const app = new Application();
    let ready = false;
    let disposed = false;

    const draw = (): void => {
      app.stage.removeChildren().forEach((child) => child.destroy());
      const { width, height } = app.screen;
      const tile = Math.floor(Math.min(width / initialState.width, height / initialState.height));
      const originX = (width - tile * initialState.width) / 2;
      const originY = (height - tile * initialState.height) / 2;

      const g = new Graphics();
      initialState.tiles.forEach((row, y) =>
        row.forEach((type, x) => {
          g.rect(originX + x * tile + 1, originY + y * tile + 1, tile - 2, tile - 2).fill(COLOR[type]);
        })
      );
      for (const unit of initialState.units) {
        const cx = originX + (unit.pos.x + 0.5) * tile;
        const cy = originY + (unit.pos.y + 0.5) * tile;
        g.circle(cx, cy, tile * 0.3).fill(unit.side === 'player' ? COLOR.ally : COLOR.enemy);
      }
      app.stage.addChild(g);
    };

    void app
      .init({
        resizeTo: element,
        background: 0x1c2620,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
      })
      .then(() => {
        if (disposed) {
          app.destroy({ removeView: true }, { children: true });
          return;
        }
        ready = true;
        app.canvas.style.display = 'block';
        element.appendChild(app.canvas);
        app.renderer.on('resize', draw);
        draw();
      });

    return () => {
      disposed = true;
      if (ready) app.destroy({ removeView: true }, { children: true });
    };
  }, [initialState]);

  return <div ref={host} className="h-svh w-full" />;
}