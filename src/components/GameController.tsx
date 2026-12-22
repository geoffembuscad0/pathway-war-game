'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { PAD_BINDINGS, padButtonForCode } from '@/renderer/input/KeyBindings';
import type { PadButton } from '@/renderer/input/KeyBindings';
import { useGameStore } from '@/store/GameStoreProvider';
import { selectCanAct, selectCanOverwatch } from '@/store/gameStore';

/**
 * The on-screen console controller, laid out like a handheld:
 *
 *      D-pad                          X
 *     (move the cursor)             Y   A
 *                                     B
 *            SELECT     START
 *
 * Each button runs the same store command that its key runs, so a tap, a click
 * and a key press all travel the same path into the game. On a computer
 * (precise pointer) every button also shows its key, and lights up while that
 * key is held, so the deck doubles as the key legend.
 */

/** Hold a D-pad direction this long before it starts repeating. */
const REPEAT_DELAY_MS = 320;
/** Then it repeats this often. */
const REPEAT_EVERY_MS = 110;

export default function ControlDeck() {
  const canAct = useGameStore(selectCanAct);
  const canOverwatch = useGameStore(selectCanOverwatch);
  const moveCursor = useGameStore((s) => s.moveCursor);
  const confirm = useGameStore((s) => s.confirm);
  const cancel = useGameStore((s) => s.cancel);
  const overwatch = useGameStore((s) => s.overwatch);
  const cycleUnit = useGameStore((s) => s.cycleUnit);
  const endTurn = useGameStore((s) => s.endTurn);
  const resetCamera = useGameStore((s) => s.resetCamera);
  const pressed = usePressedPadButtons();

  return (
    <section
      aria-label="Controls"
      className="flex-none select-none px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
    >
      <div className="mx-auto flex max-w-sm items-center justify-between">
        {/* D-pad */}
        <div role="group" aria-label="D-pad" className="grid grid-cols-3 grid-rows-3">
          <DPadKey
            button="up"
            label="Move cursor up"
            cell="col-start-2 row-start-1 rounded-t-xl"
            turn=""
            disabled={!canAct}
            pressed={pressed.has('up')}
            onPress={() => moveCursor(0, -1)}
          />
          <DPadKey
            button="left"
            label="Move cursor left"
            cell="col-start-1 row-start-2 rounded-l-xl"
            turn="-rotate-90"
            disabled={!canAct}
            pressed={pressed.has('left')}
            onPress={() => moveCursor(-1, 0)}
          />
          <div aria-hidden="true" className="col-start-2 row-start-2 bg-ground" />
          <DPadKey
            button="right"
            label="Move cursor right"
            cell="col-start-3 row-start-2 rounded-r-xl"
            turn="rotate-90"
            disabled={!canAct}
            pressed={pressed.has('right')}
            onPress={() => moveCursor(1, 0)}
          />
          <DPadKey
            button="down"
            label="Move cursor down"
            cell="col-start-2 row-start-3 rounded-b-xl"
            turn="rotate-180"
            disabled={!canAct}
            pressed={pressed.has('down')}
            onPress={() => moveCursor(0, 1)}
          />
        </div>

        {/* Face buttons, in the console diamond */}
        <div role="group" aria-label="Action buttons" className="relative h-40 w-40">
          <FaceKey
            button="x"
            letter="X"
            caption="WATCH"
            label="Overwatch"
            place="left-1/2 top-0 -translate-x-1/2"
            disabled={!canOverwatch}
            pressed={pressed.has('x')}
            onPress={overwatch}
          />
          <FaceKey
            button="y"
            letter="Y"
            caption="NEXT"
            label="Next unit"
            place="left-0 top-1/2 -translate-y-1/2"
            disabled={!canAct}
            pressed={pressed.has('y')}
            onPress={() => cycleUnit(1)}
          />
          <FaceKey
            button="a"
            letter="A"
            caption="ACT"
            label="Act: select, move or shoot at the cursor"
            place="right-0 top-1/2 -translate-y-1/2"
            accent
            disabled={!canAct}
            pressed={pressed.has('a')}
            onPress={confirm}
          />
          <FaceKey
            button="b"
            letter="B"
            caption="BACK"
            label="Back: cancel or deselect"
            place="bottom-0 left-1/2 -translate-x-1/2"
            disabled={!canAct}
            pressed={pressed.has('b')}
            onPress={cancel}
          />
        </div>
      </div>

      <div className="mt-3 flex justify-center gap-8">
        <PillKey
          button="select"
          name="SELECT"
          caption="VIEW"
          label="Reset view"
          disabled={false}
          pressed={pressed.has('select')}
          onPress={resetCamera}
        />
        <PillKey
          button="start"
          name="START"
          caption="END TURN"
          label="End turn"
          disabled={!canAct}
          pressed={pressed.has('start')}
          onPress={endTurn}
        />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

const BASE =
  'pointer-events-auto relative touch-none select-none font-display font-semibold transition-transform duration-75 motion-reduce:transition-none disabled:opacity-35 enabled:active:scale-95 data-[pressed=true]:scale-95';

function DPadKey({
  button,
  label,
  cell,
  turn,
  disabled,
  pressed,
  onPress,
}: {
  button: PadButton;
  label: string;
  cell: string;
  turn: string;
  disabled: boolean;
  pressed: boolean;
  onPress: () => void;
}) {
  return (
    <PadControl
      label={label}
      disabled={disabled}
      pressed={pressed}
      repeat
      onPress={onPress}
      className={`${BASE} ${cell} flex h-12 w-12 items-center justify-center border-2 border-paper/50 bg-ground text-paper enabled:active:bg-paper enabled:active:text-field data-[pressed=true]:bg-paper data-[pressed=true]:text-field`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-5 w-5 fill-current ${turn}`}>
        <path d="M12 6l7 11H5z" />
      </svg>
      <KeyCap button={button} className="bottom-0.5 right-1" />
    </PadControl>
  );
}

function FaceKey({
  button,
  letter,
  caption,
  label,
  place,
  accent = false,
  disabled,
  pressed,
  onPress,
}: {
  button: PadButton;
  letter: string;
  caption: string;
  label: string;
  place: string;
  accent?: boolean;
  disabled: boolean;
  pressed: boolean;
  onPress: () => void;
}) {
  const tone = accent ? 'border-ally bg-ally/25 text-paper' : 'border-paper/50 bg-ground text-paper';

  return (
    <PadControl
      label={label}
      disabled={disabled}
      pressed={pressed}
      onPress={onPress}
      className={`${BASE} absolute ${place} flex h-[3.25rem] w-[3.25rem] flex-col items-center justify-center rounded-full border-2 ${tone} enabled:active:bg-paper enabled:active:text-field data-[pressed=true]:bg-paper data-[pressed=true]:text-field`}
    >
      <span className="text-xl leading-none">{letter}</span>
      <span className="mt-0.5 text-[9px] leading-none tracking-wider">{caption}</span>
      <KeyCap button={button} className="-right-1 -top-1" />
    </PadControl>
  );
}

function PillKey({
  button,
  name,
  caption,
  label,
  disabled,
  pressed,
  onPress,
}: {
  button: PadButton;
  name: string;
  caption: string;
  label: string;
  disabled: boolean;
  pressed: boolean;
  onPress: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <PadControl
        label={label}
        disabled={disabled}
        pressed={pressed}
        onPress={onPress}
        className={`${BASE} h-8 rounded-full border-2 border-paper/50 bg-ground px-5 text-sm tracking-widest text-paper enabled:active:bg-paper enabled:active:text-field data-[pressed=true]:bg-paper data-[pressed=true]:text-field`}
      >
        {name}
        <KeyCap button={button} className="-right-1 -top-2" />
      </PadControl>
      <span aria-hidden="true" className="text-[10px] tracking-wider text-paper/60">
        {caption}
      </span>
    </div>
  );
}

/** The key that presses this button. Only shown with a precise pointer (a mouse), never on a phone. */
function KeyCap({ button, className }: { button: PadButton; className: string }) {
  return (
    <kbd
      aria-hidden="true"
      className={`pointer-events-none absolute hidden rounded bg-black/60 px-1 font-sans text-[10px] font-semibold leading-4 text-paper pointer-fine:inline-block ${className}`}
    >
      {PAD_BINDINGS[button].label}
    </kbd>
  );
}

// ---------------------------------------------------------------------------
// Press handling
// ---------------------------------------------------------------------------

function PadControl({
  label,
  disabled,
  pressed,
  repeat = false,
  onPress,
  className,
  children,
}: {
  label: string;
  disabled: boolean;
  pressed: boolean;
  repeat?: boolean;
  onPress: () => void;
  className: string;
  children: ReactNode;
}) {
  const handlers = usePress(onPress, repeat, disabled);

  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      data-pressed={pressed}
      className={className}
      {...handlers}
    >
      {children}
    </button>
  );
}

/**
 * Fires on press (not on release) so taps feel instant, and keeps firing while a
 * repeating button is held. Keyboard and screen-reader activation arrive as a
 * click with no pointer (`detail === 0`), so they work too without double firing.
 */
function usePress(action: () => void, repeat: boolean, disabled: boolean) {
  const latest = useRef(action);
  const timers = useRef<{ delay?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});

  useEffect(() => {
    latest.current = action;
  });

  const stop = useCallback(() => {
    clearTimeout(timers.current.delay);
    clearInterval(timers.current.every);
    timers.current = {};
  }, []);

  useEffect(() => {
    if (disabled) stop();
  }, [disabled, stop]);
  useEffect(() => stop, [stop]);

  return {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>): void => {
      // Browsers do not agree on whether a disabled button receives pointer events, so check.
      if (disabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Some browsers refuse capture for synthetic events; presses still work without it.
      }
      latest.current();
      if (!repeat) return;
      stop();
      timers.current.delay = setTimeout(() => {
        timers.current.every = setInterval(() => latest.current(), REPEAT_EVERY_MS);
      }, REPEAT_DELAY_MS);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    // A mouse press must not take keyboard focus, or Space / Enter would press THIS button
    // instead of acting as the A key. Tab still reaches it.
    onMouseDown: (event: ReactMouseEvent<HTMLButtonElement>): void => event.preventDefault(),
    onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>): void => event.preventDefault(),
    onClick: (event: ReactMouseEvent<HTMLButtonElement>): void => {
      if (!disabled && event.detail === 0) latest.current();
    },
  };
}

/** The pad buttons whose keys are held right now, so the on-screen button can light up. */
function usePressedPadButtons(): ReadonlySet<PadButton> {
  const [pressed, setPressed] = useState<ReadonlySet<PadButton>>(() => new Set());

  useEffect(() => {
    const update = (code: string, down: boolean): void => {
      const button = padButtonForCode(code);
      if (!button) return;
      setPressed((previous) => {
        if (previous.has(button) === down) return previous;
        const next = new Set(previous);
        if (down) next.add(button);
        else next.delete(button);
        return next;
      });
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.ctrlKey && !event.metaKey && !event.altKey) update(event.code, true);
    };
    const onKeyUp = (event: KeyboardEvent): void => update(event.code, false);
    const onBlur = (): void => setPressed(new Set());

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return pressed;
}