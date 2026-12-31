'use client';

import Link from 'next/link';
import type { UnitInfo } from '@/renderer/Game';
import { useGameStore } from '@/store/GameStoreProvider';
import {
  selectCanAct,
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
import SettingsMenu from './SettingsDialog';

/**
 * The "bottom screen" of the console layout: what is happening and who you
 * command. The controls live in GameController.tsx.
 *
 * Every piece reads only the store value it shows, so a cursor move (which
 * changes the status and info lines) does not re-render the squad buttons, and
 * a unit taking damage does not re-render the header.
 */
export function InfoScreen() {
  return (
    <section
      aria-label="Match information"
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-black/30 px-3 py-3"
    >
      <Header />
      <StatusText />
      <SquadStrip />
    </section>
  );
}

const SMALL_BUTTON =
  'border-2 border-paper/50 bg-field/85 px-3 py-1 font-display text-lg font-semibold enabled:hover:border-paper';

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

function Header() {
  const zoomIn = useGameStore((s) => s.zoomIn);
  const zoomOut = useGameStore((s) => s.zoomOut);

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-3">
        <Link href="/" className={SMALL_BUTTON}>
          Menu
        </Link>
        <PhaseIndicator />
      </div>

      <div className="flex items-center gap-2">
        <UnitCounts />
        <SettingsMenu />
        <button type="button" className={SMALL_BUTTON} aria-label="Zoom out" onClick={zoomOut}>
          &minus;
        </button>
        <button type="button" className={SMALL_BUTTON} aria-label="Zoom in" onClick={zoomIn}>
          +
        </button>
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
    <p className="mr-1 font-display text-lg font-semibold">
      <span className="text-ally">You {playerLeft}</span> <span aria-hidden="true">/</span>{' '}
      <span className="text-enemy">CPU {cpuLeft}</span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

function StatusText() {
  const status = useGameStore(selectStatusLine);
  const info = useGameStore(selectInfo);

  return (
    <div className="min-h-14">
      <p className="font-display text-xl font-semibold leading-snug" aria-live="polite">
        {status}
      </p>
      <p className="text-sm text-paper/80">{info ?? '\u00a0'}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Squad
// ---------------------------------------------------------------------------

function SquadStrip() {
  const squad = useGameStore(selectSquad);
  const selectedId = useGameStore(selectSelectedId);
  const canAct = useGameStore(selectCanAct);
  const selectUnit = useGameStore((s) => s.selectUnit);

  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="Your squad">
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
      className={`border-2 px-2 py-1 text-left disabled:opacity-35 ${
        selected ? 'border-ally bg-ally/25' : 'border-paper/40 bg-field/85 enabled:hover:border-paper'
      }`}
    >
      <span className="block truncate font-display text-lg font-semibold leading-tight">
        {slot + 1} {unit ? (unit.role === 'sniper' ? 'Sniper' : 'Rifle') : 'Down'}
      </span>
      <span className="block text-sm leading-tight text-paper/80">
        {unit ? `HP ${unit.hp}/${unit.maxHp}` : '\u00a0'}
      </span>
      <span className="block text-sm leading-tight text-paper/80">
        {unit ? `AP ${unit.ap}/${unit.maxAp}${unit.overwatch ? ' \u00b7 watch' : ''}` : '\u00a0'}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Game over
// ---------------------------------------------------------------------------

export function GameOver() {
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