'use client';

import Link from 'next/link';
import type { UnitInfo } from '@/renderer/Game';
import { useGameStore } from '@/store/GameStoreProvider';
import {
  selectCanAct,
  selectCanOverwatch,
  selectCpuLeft,
  selectInfo,
  selectIsYourPhase,
  selectPlayerLeft,
  selectSelectedId,
  selectSquad,
  selectStatusLine,
  selectTurn,
  selectWinner,
} from '@/store/gameStore';

/**
 * The HUD over the Pixi canvas.
 *
 * Every piece below reads only the store value it shows, so a mouse hover
 * (which changes the info line) does not re-render the squad buttons, and a
 * unit taking damage does not re-render the top bar. Buttons call store
 * commands, which become the same InputIntents that keys and gestures produce.
 */
export default function GameHud() {
  return (
    <>
      {/* The wrapper lets clicks fall through to the canvas; only the controls catch them. */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
        <TopBar />
        <BottomPanel />
      </div>
      <GameOver />
    </>
  );
}

const BUTTON =
  'pointer-events-auto border-2 border-paper/50 bg-field/85 px-3 py-1.5 font-display text-lg font-semibold backdrop-blur-sm enabled:hover:border-paper disabled:opacity-35';

// ---------------------------------------------------------------------------
// Top bar
// ---------------------------------------------------------------------------

function TopBar() {
  return (
    <header className="flex items-start justify-between gap-3 px-3 py-2">
      <div className="flex items-center gap-3">
        <Link href="/" className={BUTTON}>
          Menu
        </Link>
        <PhaseIndicator />
      </div>

      <div className="flex items-center gap-2">
        <UnitCounts />
        <CameraButtons />
      </div>
    </header>
  );
}

function PhaseIndicator() {
  const turn = useGameStore(selectTurn);
  const yourPhase = useGameStore(selectIsYourPhase);

  return (
    <p className="font-display text-xl font-semibold">
      Turn {turn} <span aria-hidden="true">&middot;</span>{' '}
      <span className={yourPhase ? 'text-ally' : 'text-enemy'}>{yourPhase ? 'Your phase' : 'Enemy phase'}</span>
    </p>
  );
}

function UnitCounts() {
  const playerLeft = useGameStore(selectPlayerLeft);
  const cpuLeft = useGameStore(selectCpuLeft);

  return (
    <p className="mr-2 hidden font-display text-xl font-semibold sm:block">
      <span className="text-ally">You {playerLeft}</span> <span aria-hidden="true">/</span>{' '}
      <span className="text-enemy">CPU {cpuLeft}</span>
    </p>
  );
}

function CameraButtons() {
  const zoomIn = useGameStore((s) => s.zoomIn);
  const zoomOut = useGameStore((s) => s.zoomOut);
  const resetCamera = useGameStore((s) => s.resetCamera);

  return (
    <>
      <button type="button" className={BUTTON} aria-label="Zoom out" onClick={zoomOut}>
        &minus;
      </button>
      <button type="button" className={BUTTON} aria-label="Zoom in" onClick={zoomIn}>
        +
      </button>
      <button type="button" className={BUTTON} onClick={resetCamera}>
        Reset view
      </button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Bottom panel
// ---------------------------------------------------------------------------

function BottomPanel() {
  return (
    <footer className="flex flex-col gap-2 bg-gradient-to-t from-field via-field/80 to-transparent px-3 pb-3 pt-8">
      <StatusText />
      <div className="flex flex-wrap items-stretch justify-between gap-2">
        <SquadStrip />
        <ActionButtons />
      </div>
    </footer>
  );
}

function StatusText() {
  const status = useGameStore(selectStatusLine);
  const info = useGameStore(selectInfo);

  return (
    <div className="min-h-12">
      <p className="font-display text-xl font-semibold" aria-live="polite">
        {status}
      </p>
      <p className="text-sm text-paper/80">{info ?? '\u00a0'}</p>
    </div>
  );
}

function SquadStrip() {
  const squad = useGameStore(selectSquad);
  const selectedId = useGameStore(selectSelectedId);
  const canAct = useGameStore(selectCanAct);
  const selectUnit = useGameStore((s) => s.selectUnit);

  return (
    <div className="flex gap-2" role="group" aria-label="Your squad">
      {squad.map((unit, slot) => (
        <SquadButton
          key={slot}
          slot={slot}
          unit={unit}
          selected={unit !== null && unit.id === selectedId}
          disabled={!canAct || unit === null}
          onSelect={() => selectUnit(slot)}
        />
      ))}
    </div>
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

function ActionButtons() {
  const canAct = useGameStore(selectCanAct);
  const canOverwatch = useGameStore(selectCanOverwatch);
  const hasSelection = useGameStore((s) => selectSelectedId(s) !== null);
  const cancel = useGameStore((s) => s.cancel);
  const overwatch = useGameStore((s) => s.overwatch);
  const endTurn = useGameStore((s) => s.endTurn);

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={BUTTON} disabled={!canAct || !hasSelection} onClick={cancel}>
        Cancel <kbd className="text-sm text-paper/60">Esc</kbd>
      </button>
      <button type="button" className={BUTTON} disabled={!canOverwatch} onClick={overwatch}>
        Overwatch <kbd className="text-sm text-paper/60">O</kbd>
      </button>
      <button
        type="button"
        disabled={!canAct}
        onClick={endTurn}
        className="pointer-events-auto bg-paper px-4 py-1.5 font-display text-lg font-semibold text-field enabled:hover:bg-white disabled:opacity-35"
      >
        End turn <kbd className="text-sm text-field/60">T</kbd>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Game over
// ---------------------------------------------------------------------------

function GameOver() {
  const winner = useGameStore(selectWinner);
  const restart = useGameStore((s) => s.restart);
  if (!winner) return null;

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
            onClick={restart}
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
