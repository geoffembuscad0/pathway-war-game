import { describe, expect, it } from 'vitest';
import { isRepeatable, KEY_PAN_STEP_PX, KEY_ZOOM_FACTOR, mapKeyToIntent } from './KeyBindings';

describe('mapKeyToIntent', () => {
  it('maps arrow keys to cursor movement', () => {
    expect(mapKeyToIntent('ArrowUp')).toEqual({ type: 'moveCursor', dx: 0, dy: -1 });
    expect(mapKeyToIntent('ArrowDown')).toEqual({ type: 'moveCursor', dx: 0, dy: 1 });
    expect(mapKeyToIntent('ArrowLeft')).toEqual({ type: 'moveCursor', dx: -1, dy: 0 });
    expect(mapKeyToIntent('ArrowRight')).toEqual({ type: 'moveCursor', dx: 1, dy: 0 });
  });

  it('maps Enter and Space to confirm, Escape to cancel', () => {
    expect(mapKeyToIntent('Enter')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('NumpadEnter')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('Space')).toEqual({ type: 'confirm' });
    expect(mapKeyToIntent('Escape')).toEqual({ type: 'cancel' });
  });

  it('maps Q and E to previous and next unit', () => {
    expect(mapKeyToIntent('KeyQ')).toEqual({ type: 'cycleUnit', direction: -1 });
    expect(mapKeyToIntent('KeyE')).toEqual({ type: 'cycleUnit', direction: 1 });
  });

  it('maps number keys to zero-based unit selection', () => {
    expect(mapKeyToIntent('Digit1')).toEqual({ type: 'selectUnit', index: 0 });
    expect(mapKeyToIntent('Digit4')).toEqual({ type: 'selectUnit', index: 3 });
    expect(mapKeyToIntent('Numpad2')).toEqual({ type: 'selectUnit', index: 1 });
  });

  it('maps O to overwatch and T to end turn', () => {
    expect(mapKeyToIntent('KeyO')).toEqual({ type: 'overwatch' });
    expect(mapKeyToIntent('KeyT')).toEqual({ type: 'endTurn' });
  });

  it('pans the board opposite to the direction the player wants to look', () => {
    // W = look up, so the board slides down (positive dy).
    expect(mapKeyToIntent('KeyW')).toEqual({ type: 'panBy', dx: 0, dy: KEY_PAN_STEP_PX });
    expect(mapKeyToIntent('KeyS')).toEqual({ type: 'panBy', dx: 0, dy: -KEY_PAN_STEP_PX });
    expect(mapKeyToIntent('KeyA')).toEqual({ type: 'panBy', dx: KEY_PAN_STEP_PX, dy: 0 });
    expect(mapKeyToIntent('KeyD')).toEqual({ type: 'panBy', dx: -KEY_PAN_STEP_PX, dy: 0 });
  });

  it('zooms in and out by inverse factors and resets with 0', () => {
    expect(mapKeyToIntent('Equal')).toEqual({ type: 'zoomBy', factor: KEY_ZOOM_FACTOR });
    expect(mapKeyToIntent('Minus')).toEqual({ type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR });
    expect(mapKeyToIntent('Digit0')).toEqual({ type: 'resetCamera' });
  });

  it('returns null for keys the game does not use', () => {
    expect(mapKeyToIntent('KeyZ')).toBeNull();
    expect(mapKeyToIntent('F5')).toBeNull();
    expect(mapKeyToIntent('Tab')).toBeNull(); // Tab must stay free for keyboard navigation
  });
});

describe('isRepeatable', () => {
  it('allows holding movement and camera keys', () => {
    expect(isRepeatable({ type: 'moveCursor', dx: 1, dy: 0 })).toBe(true);
    expect(isRepeatable({ type: 'panBy', dx: 1, dy: 0 })).toBe(true);
    expect(isRepeatable({ type: 'zoomBy', factor: 1.25 })).toBe(true);
  });

  it('never repeats one-shot commands, especially End Turn', () => {
    expect(isRepeatable({ type: 'endTurn' })).toBe(false);
    expect(isRepeatable({ type: 'confirm' })).toBe(false);
    expect(isRepeatable({ type: 'overwatch' })).toBe(false);
    expect(isRepeatable({ type: 'cancel' })).toBe(false);
  });
});