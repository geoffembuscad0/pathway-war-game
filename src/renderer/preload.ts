/**
 * preload.ts
 *
 * Everything the game needs BEFORE the first frame, run as an ordered list of
 * weighted steps so the loading screen can show honest progress:
 *
 *   fonts     -> document.fonts.ready (next/font files are downloaded)
 *   assets    -> PixiJS Assets cache (textures, spritesheets, audio later)
 *   extra     -> steps the caller adds (PlayClient adds the game screen code)
 *   state     -> the engine builds the initial GameState from a fresh seed
 *
 * Plain TypeScript, no React. Browser-only (uses document and crypto).
 *
 * Pixi's Assets cache is global, so anything loaded here is already in memory
 * when Game.ts asks for it with Assets.get(...), and a second visit to /play
 * in the same tab skips the downloads entirely.
 */

import { Assets } from 'pixi.js';
import { createInitialState } from '@/engine/GameState';
import type { GameState } from '@/engine/types';

/**
 * Asset URLs to preload. The MVP draws shapes, so this is empty today.
 * When art arrives, list it here (files live in public/assets/...):
 *   export const GAME_ASSETS = ['/assets/tiles/tiles.json', '/assets/sprites/units.json'];
 */
export const GAME_ASSETS: string[] = [];

export interface PreloadProgress {
  /** 0 to 1 across all steps, weighted. */
  progress: number;
  /** Plain-language description of the step that is running. */
  label: string;
}

export interface PreloadStep {
  id: string;
  label: string;
  /** Rough share of the total wait. Bigger = bigger slice of the bar. */
  weight: number;
  /** Call report(0..1) for progress inside the step (optional). */
  run: (report: (fraction: number) => void) => Promise<void>;
}

export interface PreloadOptions {
  onProgress: (update: PreloadProgress) => void;
  /** Extra steps, run after assets and before the engine builds the state. */
  extraSteps?: PreloadStep[];
}

export interface PreloadResult {
  initialState: GameState;
}

export async function preloadGame({ onProgress, extraSteps = [] }: PreloadOptions): Promise<PreloadResult> {
  const out: { state?: GameState } = {};

  const steps: PreloadStep[] = [
    {
      id: 'fonts',
      label: 'Loading fonts',
      weight: 1,
      run: async () => {
        await document.fonts.ready;
      },
    },
    {
      id: 'assets',
      label: 'Loading graphics',
      weight: 4,
      run: async (report) => {
        if (GAME_ASSETS.length === 0) return;
        await Assets.load(GAME_ASSETS, report);
      },
    },
    ...extraSteps,
    {
      id: 'state',
      label: 'Deploying squads',
      weight: 1,
      run: async () => {
        out.state = createInitialState(randomSeed());
      },
    },
  ];

  const total = steps.reduce((sum, step) => sum + step.weight, 0);
  let done = 0;

  for (const step of steps) {
    onProgress({ progress: done / total, label: step.label });
    await step.run((fraction) =>
      onProgress({ progress: (done + step.weight * clamp01(fraction)) / total, label: step.label })
    );
    done += step.weight;
  }

  if (!out.state) throw new Error('The game state was not created');
  onProgress({ progress: 1, label: 'Ready' });
  return { initialState: out.state };
}

/** A fresh 32-bit seed per match. The engine itself never calls Math.random(). */
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] | 0;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}