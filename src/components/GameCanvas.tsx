'use client';

import { useEffect, useRef } from 'react';
import { CpuController } from '@/engine/ai/CpuController';
import type { GameState } from '@/engine/types';
import { Game } from '@/renderer/Game';
import { GameStoreProvider, useGameStore, useGameStoreApi } from '@/store/GameStoreProvider';
import { selectHasSnapshot } from '@/store/gameStore';
import ControlDeck from './GameController';
import { GameOver, InfoScreen } from './GameHud';
import { createInitialState } from '@/engine/GameState';
import { randomSeed } from '@/renderer/preload';
import type { GameSave } from '@/renderer/Game';

export interface GameCanvasProps {
  /** Built by the preloader, so the board can draw on the very first frame. */
  initialState: GameState;
}

/**
 * The match screen, laid out like a handheld console.
 *
 *   Portrait phone                      Wide screen or landscape tablet
 *   +------------------+                +---------------------+-----------+
 *   |   TOP SCREEN     |                |                     | info      |
 *   |   (Pixi board)   |                |    TOP SCREEN       | screen    |
 *   +------------------+                |    (Pixi board)     +-----------+
 *   |   BOTTOM SCREEN  |                |                     | controls  |
 *   |   (info, squad)  |                |                     | (key caps |
 *   +------------------+                |                     |  shown)   |
 *   |  VIEW  END TURN  |                +---------------------+-----------+
 *   |  D-pad    WATCH  |
 *   |        NEXT BACK ACT|
 *   +------------------+
 *
 * Game (renderer/Game.ts) draws the board and reports snapshots into the game
 * store; the screens and the control deck read and command that store. The HUD
 * never touches Pixi or the engine, and the buttons send the same InputIntents
 * that keys and gestures produce.
 *
 * The CPU is plugged in with `controller`. To try the easy opponent while testing,
 * swap in `new SimpleCpuController()` (engine/ai/SimpleCpuController.ts).
 */
export default function GameCanvas({ initialState }: GameCanvasProps) {
  return (
    <GameStoreProvider>
      <GameScreen initialState={initialState} />
    </GameStoreProvider>
  );
}

function GameScreen({ initialState }: GameCanvasProps) {
  const store = useGameStoreApi();
  const host = useRef<HTMLDivElement>(null);
  const ready = useGameStore(selectHasSnapshot);

  // Create and destroy the scene. Strict Mode mounts twice in dev, and Game
  // cleans up safely even if destroyed mid-start.
  /** The match as it was when the scene was last destroyed. */
  const saved = useRef<GameSave | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;

    const { setSnapshot, attach, detach } = store.getState();

    // Resume an unfinished match. A finished one gets a fresh battle.
    const finished = Boolean(saved.current?.state.winner);
    const resume = finished ? null : saved.current;

    const game = new Game({
      initialState: resume?.state ?? (finished ? createInitialState(randomSeed()) : initialState),
      squadIds: resume?.squadIds,
      controller: new CpuController(),
      onChange: setSnapshot,
    });
    attach(game);
    void game.mount(element);

    return () => {
      saved.current = game.save();
      game.destroy();
      detach();
    };
  }, [initialState, store]);

  return (
    <div className="relative flex h-svh flex-col overflow-hidden bg-black/50 landscape:sm:grid landscape:sm:grid-cols-[minmax(0,1fr)_26rem] landscape:sm:grid-rows-[minmax(0,1fr)]">
      {/* Top screen: the Pixi board */}
      <section aria-label="Battlefield" className="flex-none p-2 landscape:sm:min-h-0 landscape:sm:p-3">
        <div className="relative aspect-[4/3] max-h-[48svh] w-full overflow-hidden border-4 border-black/70 bg-field landscape:sm:aspect-auto landscape:sm:h-full landscape:sm:max-h-none">
          <div ref={host} className="absolute inset-0" />
        </div>
      </section>

      {/* Bottom half: the info screen and the control deck */}
      <div className="flex min-h-0 flex-1 flex-col border-t-4 border-black/70 bg-ground/40 landscape:sm:border-l-4 landscape:sm:border-t-0">
        {ready ? (
          <>
            <InfoScreen />
            <ControlDeck />
          </>
        ) : null}
      </div>

      <GameOver />
    </div>
  );
}