'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import type { GameState } from '@/engine/types';
import { preloadGame } from '@/renderer/preload';
import type { GameCanvasProps } from './GameCanvas';
import LoadingScreen from './LoadingScreen';

/** Keep the loading screen up at least this long, so a fast load does not flash. */
const MIN_LOADING_MS = 700;

interface Session {
  Canvas: ComponentType<GameCanvasProps>;
  initialState: GameState;
}

/**
 * Owns the start-up of a match:
 *   loading screen -> preloadGame() -> game canvas
 *
 * The game screen code (and with it Pixi's renderer) is fetched as one of the
 * preload steps, so it is downloaded and parsed while the loading screen is
 * showing, never after the player sees the board.
 */
export default function PlayClient() {
  const [progress, setProgress] = useState(0);
  const [label, setLabel] = useState('Starting up');
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Survives a hidden route, so returning to /play does not load a second match. */
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return; // returning to /play: keep the session
    let cancelled = false; // Strict Mode runs this effect twice in development
    let Canvas: ComponentType<GameCanvasProps> | null = null;
    const startedAt = performance.now();

    preloadGame({
      onProgress: (update) => {
        if (cancelled) return;
        setProgress(update.progress);
        setLabel(update.label);
      },
      extraSteps: [
        {
          id: 'screen',
          label: 'Loading the battlefield',
          weight: 3,
          run: async () => {
            Canvas = (await import('./GameCanvas')).default;
          },
        },
      ],
    })
      .then(async ({ initialState }) => {
        const wait = MIN_LOADING_MS - (performance.now() - startedAt);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        if (!cancelled && Canvas) setSession({ Canvas, initialState });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = (): void => {
    setFailed(false);
    setProgress(0);
    setLabel('Starting up');
    setAttempt((n) => n + 1);
  };

  if (session) {
    const { Canvas, initialState } = session;
    return <Canvas initialState={initialState} />;
  }

  if (failed) {
    return (
      <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-5 px-5">
        <h1 className="font-display text-5xl font-extrabold leading-none">Could not load the game</h1>
        <p className="text-lg">Check your connection, then try again.</p>
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            onClick={retry}
            className="bg-paper px-7 py-3 font-display text-2xl font-semibold text-field hover:bg-white"
          >
            Try again
          </button>
          <Link
            href="/"
            className="border-2 border-paper/50 px-7 py-3 font-display text-2xl font-semibold hover:border-paper"
          >
            Back to menu
          </Link>
        </div>
      </main>
    );
  }

  return <LoadingScreen progress={progress} label={label} />;
}