import { describe, expect, it } from 'vitest';
import {
  isRepeatable,
  KEY_ZOOM_FACTOR,
  mapKeyToIntent,
  PAD_BINDINGS,
  padButtonForCode,
} from './KeyBindings';
import type { PadButton } from './KeyBindings';

describe('mapKeyToIntent: the D-pad', () => {
  it('maps W A S D to cursor movement', () => {
    expect(mapKeyToIntent('KeyW')).toEqual({ type: 'moveCursor', dx: 0, dy: -1 });
    expect(mapKeyToIntent('KeyS')).toEqual({ type: 'moveCursor', dx: 0, dy: 1 });
    expect(mapKeyToIntent('KeyA')).toEqual({ type: 'moveCursor', dx: -1, dy: 0 });
    expect(mapKeyToIntent('KeyD')).toEqual({ type: 'moveCursor', dx: 1, dy: 0 });
  });

  it('maps the arrow keys the same way', () => {
    expect(mapKeyToIntent('ArrowUp')).toEqual(mapKeyToIntent('KeyW'));
    expect(mapKeyToIntent('ArrowDown')).toEqual(mapKeyToIntent('KeyS'));
    expect(mapKeyToIntent('ArrowLeft')).toEqual(mapKeyToIntent('KeyA'));
    expect(mapKeyToIntent('ArrowRight')).toEqual(mapKeyToIntent('KeyD'));
  });
});

describe('mapKeyToIntent: the action buttons', () => {
  it('maps L (ACT) and Enter / Space to act', () => {
    expect(mapKeyToIntent('KeyL')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('Enter')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('NumpadEnter')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('Space')).toEqual({ type: 'confirm' });
  });

  it('maps K (BACK) and Escape to back', () => {
    expect(mapKeyToIntent('KeyK')).toEqual({ type: 'cancel' });
    expect(mapKeyToIntent('Escape')).toEqual({ type: 'cancel' });
  });

  it('maps I (WATCH) and O to overwatch', () => {
    expect(mapKeyToIntent('KeyI')).toEqual({ type: 'overwatch' });
    expect(mapKeyToIntent('KeyO')).toEqual({ type: 'overwatch' });
  });

  it('maps J (NEXT) and E to the next unit, and Q to the previous one', () => {
    expect(mapKeyToIntent('KeyJ')).toEqual({ type: 'cycleUnit', direction: 1 });
    expect(mapKeyToIntent('KeyE')).toEqual({ type: 'cycleUnit', direction: 1 });
    expect(mapKeyToIntent('KeyQ')).toEqual({ type: 'cycleUnit', direction: -1 });
  });
});

describe('mapKeyToIntent: End turn, View and the rest', () => {
  it('maps T (END TURN) to end turn', () => {
    expect(mapKeyToIntent('KeyT')).toEqual({ type: 'endTurn' });
  });

  it('maps R (VIEW) and 0 to reset the camera', () => {
    expect(mapKeyToIntent('KeyR')).toEqual({ type: 'resetCamera' });
    expect(mapKeyToIntent('Digit0')).toEqual({ type: 'resetCamera' });
    expect(mapKeyToIntent('Numpad0')).toEqual({ type: 'resetCamera' });
  });

  it('maps number keys to zero-based unit selection', () => {
    expect(mapKeyToIntent('Digit1')).toEqual({ type: 'selectUnit', index: 0 });
    expect(mapKeyToIntent('Digit4')).toEqual({ type: 'selectUnit', index: 3 });
    expect(mapKeyToIntent('Numpad2')).toEqual({ type: 'selectUnit', index: 1 });
  });

  it('zooms in and out by inverse factors', () => {
    expect(mapKeyToIntent('Equal')).toEqual({ type: 'zoomBy', factor: KEY_ZOOM_FACTOR });
    expect(mapKeyToIntent('Minus')).toEqual({ type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR });
  });

  it('has no keyboard pan keys: the camera follows the cursor instead', () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown']) {
      expect(mapKeyToIntent(code)?.type).not.toBe('panBy');
    }
  });

  it('returns null for keys the game does not use', () => {
    expect(mapKeyToIntent('KeyZ')).toBeNull();
    expect(mapKeyToIntent('F5')).toBeNull();
    expect(mapKeyToIntent('Tab')).toBeNull(); // Tab must stay free for keyboard navigation
  });

  it('hands out a fresh object each time, so callers cannot change the table', () => {
    const first = mapKeyToIntent('KeyL');
    const second = mapKeyToIntent('KeyL');
    expect(first).not.toBe(second);
    expect(first).not.toBe(PAD_BINDINGS.act.intent);
  });
});

describe('the pad table', () => {
  const buttons = Object.keys(PAD_BINDINGS) as PadButton[];

  it('has all ten controller buttons', () => {
    expect(buttons.sort()).toEqual(['act', 'back', 'down', 'endTurn', 'left', 'next', 'right', 'up', 'view', 'watch']);
  });

  it('never gives one key to two buttons', () => {
    const seen = new Map<string, PadButton>();
    for (const button of buttons) {
      for (const code of PAD_BINDINGS[button].codes) {
        expect(seen.has(code), `${code} is bound twice`).toBe(false);
        seen.set(code, button);
      }
    }
  });

  it('shows a key label that really presses the button', () => {
    for (const button of buttons) {
      const { label, codes } = PAD_BINDINGS[button];
      expect(codes).toContain(`Key${label}`);
    }
  });

  it('finds the button for a key, so the on-screen button can light up', () => {
    expect(padButtonForCode('KeyL')).toBe('act');
    expect(padButtonForCode('Space')).toBe('act');
    expect(padButtonForCode('ArrowLeft')).toBe('left');
    expect(padButtonForCode('KeyT')).toBe('endTurn');
    expect(padButtonForCode('KeyZ')).toBeNull();
  });
});

describe('isRepeatable', () => {
  it('allows holding cursor and zoom keys', () => {
    expect(isRepeatable({ type: 'moveCursor', dx: 1, dy: 0 })).toBe(true);
    expect(isRepeatable({ type: 'panBy', dx: 1, dy: 0 })).toBe(true);
    expect(isRepeatable({ type: 'zoomBy', factor: 1.25 })).toBe(true);
  });

  it('never repeats one-shot commands, especially End Turn', () => {
    expect(isRepeatable({ type: 'endTurn' })).toBe(false);
    expect(isRepeatable({ type: 'confirm' })).toBe(false);
    expect(isRepeatable({ type: 'overwatch' })).toBe(false);
    expect(isRepeatable({ type: 'cancel' })).toBe(false);
    expect(isRepeatable({ type: 'cycleUnit', direction: 1 })).toBe(false);
  });
});

describe('the action cluster mirrors the keyboard', () => {
  it('uses I J K L, the upside-down T, for WATCH on top and NEXT, BACK, ACT in the row below', () => {
    expect(PAD_BINDINGS.watch.label).toBe('I');
    expect(PAD_BINDINGS.next.label).toBe('J');
    expect(PAD_BINDINGS.back.label).toBe('K');
    expect(PAD_BINDINGS.act.label).toBe('L');
  });
});