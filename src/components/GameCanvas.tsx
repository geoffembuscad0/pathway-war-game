'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CpuController } from '@/engine/ai/CpuController';
import type { GameState } from '@/engine/types';
import { Game } from '@/renderer/Game';
import type { GameSnapshot, UnitInfo } from '@/renderer/Game';
import type { InputIntent } from '@/renderer/input/InputIntent';

export interface GameCanvasProps {
  /** Built by the preloader, so the board can draw on the very first frame. */
  initialState: GameState;
}

/**
 * Mounts the Pixi scene (renderer/Game.ts) and draws the HUD on top of it.
 *
 * The HUD never touches Pixi or the engine. It reads a GameSnapshot and sends
 * InputIntents back, the same ones keys and gestures produce, so a button, a
 * key press and a tap all travel the exact same path.
 *
 * The CPU is plugged in with `controller`. To try the easy opponent while testing,
 * swap in `new SimpleCpuController()` (engine/ai/SimpleCpuController.ts).
 */
export default function GameCanvas({ initialState }: GameCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);

  // Create and destroy the scene. Strict Mode mounts twice in dev, and Game
  // cleans up safely even if destroyed mid-start.
  useEffect(() => {
    const element = host.current;
    if (!element) return;

    const instance = new Game({ initialState, controller: new CpuController(), onChange: setSnap });
    game.current = instance;
    void instance.mount(element);

    return () => {
      instance.destroy();
      game.current = null;
    };
  }, [initialState]);

  const send = (intent: InputIntent): void => game.current?.dispatch(intent);

  return (
    <div className="relative h-svh w-full overflow-hidden">
      <div ref={host} className="absolute inset-0" />
      {snap && <Hud snap={snap} send={send} onRestart={() => game.current?.restart()} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

interface HudProps {
  snap: GameSnapshot;
  send: (intent: InputIntent) => void;
  onRestart: () => void;
}

const BUTTON =
  'pointer-events-auto border-2 border-paper/50 bg-field/85 px-3 py-1.5 font-display text-lg font-semibold backdrop-blur-sm enabled:hover:border-paper disabled:opacity-35';

function Hud({ snap, send, onRestart }: HudProps) {
  const yourPhase = snap.activeSide === 'player';

  return (
    <>
      {/* The wrapper lets clicks fall through to the canvas; only the controls catch them. */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
        <header className="flex items-start justify-between gap-3 px-3 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className={BUTTON}>
              Menu
            </Link>
            <p className="font-display text-xl font-semibold">
              Turn {snap.turn} <span aria-hidden="true">&middot;</span>{' '}
              <span className={yourPhase ? 'text-ally' : 'text-enemy'}>{yourPhase ? 'Your phase' : 'Enemy phase'}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <p className="mr-2 hidden font-display text-xl font-semibold sm:block">
              <span className="text-ally">You {snap.playerLeft}</span> <span aria-hidden="true">/</span>{' '}
              <span className="text-enemy">CPU {snap.cpuLeft}</span>
            </p>
            <button type="button" className={BUTTON} aria-label="Zoom out" onClick={() => send({ type: 'zoomBy', factor: 1 / 1.25 })}>
              &minus;
            </button>
            <button type="button" className={BUTTON} aria-label="Zoom in" onClick={() => send({ type: 'zoomBy', factor: 1.25 })}>
              +
            </button>
            <button type="button" className={BUTTON} onClick={() => send({ type: 'resetCamera' })}>
              Reset view
            </button>
          </div>
        </header>

        <footer className="flex flex-col gap-2 bg-gradient-to-t from-field via-field/80 to-transparent px-3 pb-3 pt-8">
          <div className="min-h-12">
            <p className="font-display text-xl font-semibold" aria-live="polite">
              {snap.preview ?? snap.message}
            </p>
            <p className="text-sm text-paper/80">{snap.info ?? '\u00a0'}</p>
          </div>

          <div className="flex flex-wrap items-stretch justify-between gap-2">
            <div className="flex gap-2" role="group" aria-label="Your squad">
              {snap.squad.map((unit, slot) => (
                <SquadButton
                  key={slot}
                  slot={slot}
                  unit={unit}
                  selected={unit !== null && unit.id === snap.selectedId}
                  disabled={!snap.canAct || unit === null}
                  onSelect={() => send({ type: 'selectUnit', index: slot })}
                />
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" className={BUTTON} disabled={!snap.canAct || !snap.selectedId} onClick={() => send({ type: 'cancel' })}>
                Cancel <kbd className="text-sm text-paper/60">Esc</kbd>
              </button>
              <button type="button" className={BUTTON} disabled={!snap.canOverwatch} onClick={() => send({ type: 'overwatch' })}>
                Overwatch <kbd className="text-sm text-paper/60">O</kbd>
              </button>
              <button
                type="button"
                disabled={!snap.canAct}
                onClick={() => send({ type: 'endTurn' })}
                className="pointer-events-auto bg-paper px-4 py-1.5 font-display text-lg font-semibold text-field enabled:hover:bg-white disabled:opacity-35"
              >
                End turn <kbd className="text-sm text-field/60">T</kbd>
              </button>
            </div>
          </div>
        </footer>
      </div>

      {snap.winner && <GameOver winner={snap.winner} onRestart={onRestart} />}
    </>
  );
}

function SquadButton({
  slot,
  unit,
  selected,
  disabled,
  onSelect,
}: {
  slot: number;
  unit: UnitInfo | null;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const roleName = unit ? (unit.role === 'sniper' ? 'Sniper' : 'Rifleman') : '';

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={
        unit
          ? `Unit ${slot + 1}, ${roleName}, HP ${unit.hp} of ${unit.maxHp}, AP ${unit.ap} of ${unit.maxAp}`
          : `Unit ${slot + 1}, down`
      }
      className={`pointer-events-auto min-w-20 border-2 px-2 py-1 text-left backdrop-blur-sm disabled:opacity-35 ${
        selected ? 'border-ally bg-ally/25' : 'border-paper/40 bg-field/85 enabled:hover:border-paper'
      }`}
    >
      <span className="block font-display text-lg font-semibold leading-tight">
        {slot + 1} {unit ? (unit.role === 'sniper' ? 'Sniper' : 'Rifle') : 'Down'}
        {unit?.overwatch && <span className="text-paper/70"> (watch)</span>}
      </span>
      <span className="block text-sm leading-tight text-paper/80">
        {unit ? `HP ${unit.hp}/${unit.maxHp} \u00b7 AP ${unit.ap}/${unit.maxAp}` : '\u00a0'}
      </span>
    </button>
  );
}

function GameOver({ winner, onRestart }: { winner: 'player' | 'cpu'; onRestart: () => void }) {
  const won = winner === 'player';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="game-over-title"
      className="absolute inset-0 z-10 flex items-center justify-center bg-field/80 px-5 backdrop-blur-sm"
    >
      <div className="w-full max-w-md border border-paper/20 bg-field p-8">
        <h2
          id="game-over-title"
          className={`font-display text-6xl font-extrabold leading-none ${won ? 'text-ally' : 'text-enemy'}`}
        >
          {won ? 'Victory' : 'Defeat'}
        </h2>
        <p className="mt-4 text-lg">{won ? 'The enemy squad is wiped out.' : 'Your squad has been wiped out.'}</p>
        <div className="mt-8 flex flex-wrap gap-4">
          <button
            type="button"
            autoFocus
            onClick={onRestart}
            className="bg-paper px-7 py-3 font-display text-2xl font-semibold text-field hover:bg-white"
          >
            Play again
          </button>
          <Link
            href="/"
            className="border-2 border-paper/50 px-7 py-3 font-display text-2xl font-semibold hover:border-paper"
          >
            Back to menu
          </Link>
        </div>
      </div>
    </div>
  );
}