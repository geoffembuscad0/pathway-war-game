import { describe, expect, it, vi } from 'vitest';
import type { GameSnapshot, UnitInfo } from '../renderer/Game';
import type { InputIntent } from '../renderer/input/InputIntent';
import { KEY_ZOOM_FACTOR } from '../renderer/input/KeyBindings';
import { DEFAULT_SETTINGS } from './settings';
import {
  createGameStore,
  selectCanAct,
  selectCanOverwatch,
  selectCpuLeft,
  selectFog,
  selectHasSnapshot,
  selectInfo,
  selectIsYourPhase,
  selectPlayerLeft,
  selectSelectedId,
  selectSquad,
  selectStatusLine,
  selectTurn,
  selectWinner,
  shareUnchanged,
} from './gameStore';

function unit(id: string, overrides: Partial<UnitInfo> = {}): UnitInfo {
  return { id, role: 'rifleman', hp: 10, maxHp: 10, ap: 4, maxAp: 4, overwatch: false, ...overrides };
}

function snapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    turn: 1,
    activeSide: 'player',
    winner: null,
    busy: false,
    canAct: true,
    selectedId: null,
    squad: [unit('player-1'), unit('player-2', { role: 'sniper', hp: 8, maxHp: 8 }), unit('player-3'), unit('player-4')],
    playerLeft: 4,
    cpuLeft: 4,
    canOverwatch: false,
    message: 'Select a unit',
    preview: null,
    info: null,
    ...overrides,
  };
}

function fakeBridge() {
  return {
    dispatch: vi.fn<(intent: InputIntent) => void>(),
    restart: vi.fn<() => void>(),
    setFog: vi.fn<(enabled: boolean) => void>(),
  };
}

describe('a new store', () => {
  it('starts empty, and the selectors have safe defaults', () => {
    const state = createGameStore().getState();

    expect(state.snapshot).toBeNull();
    expect(state.bridge).toBeNull();
    expect(selectHasSnapshot(state)).toBe(false);
    expect(selectTurn(state)).toBe(1);
    expect(selectIsYourPhase(state)).toBe(true);
    expect(selectCanAct(state)).toBe(false);
    expect(selectCanOverwatch(state)).toBe(false);
    expect(selectSelectedId(state)).toBeNull();
    expect(selectSquad(state)).toEqual([]);
    expect(selectStatusLine(state)).toBe('');
    expect(selectInfo(state)).toBeNull();
    expect(selectWinner(state)).toBeNull();
  });

  it('gives every match its own store', () => {
    const a = createGameStore();
    const b = createGameStore();
    a.getState().setSnapshot(snapshot({ turn: 5 }));
    expect(selectTurn(b.getState())).toBe(1);
  });
});

describe('snapshots and selectors', () => {
  it('stores the snapshot and exposes it through the selectors', () => {
    const store = createGameStore();
    store.getState().setSnapshot(
      snapshot({
        turn: 3,
        activeSide: 'cpu',
        playerLeft: 2,
        cpuLeft: 1,
        selectedId: 'player-2',
        canOverwatch: true,
        message: 'Enemy phase',
        preview: 'Shoot: 55% to hit',
        info: 'Open ground',
      })
    );
    const state = store.getState();

    expect(selectHasSnapshot(state)).toBe(true);
    expect(selectTurn(state)).toBe(3);
    expect(selectIsYourPhase(state)).toBe(false);
    expect(selectPlayerLeft(state)).toBe(2);
    expect(selectCpuLeft(state)).toBe(1);
    expect(selectSelectedId(state)).toBe('player-2');
    expect(selectCanOverwatch(state)).toBe(true);
    expect(selectInfo(state)).toBe('Open ground');
  });

  it('shows the preview in the status line when there is one, otherwise the message', () => {
    const store = createGameStore();
    store.getState().setSnapshot(snapshot({ message: 'Select a unit', preview: null }));
    expect(selectStatusLine(store.getState())).toBe('Select a unit');

    store.getState().setSnapshot(snapshot({ message: 'Select a unit', preview: 'Move here: 2 AP' }));
    expect(selectStatusLine(store.getState())).toBe('Move here: 2 AP');
  });

  it('reports the winner', () => {
    const store = createGameStore();
    store.getState().setSnapshot(snapshot({ winner: 'player' }));
    expect(selectWinner(store.getState())).toBe('player');
  });
});

describe('structural sharing', () => {
  it('keeps the same squad array when only unrelated fields change', () => {
    const store = createGameStore();
    store.getState().setSnapshot(snapshot());
    const before = selectSquad(store.getState());

    store.getState().setSnapshot(snapshot({ info: 'Cover tile', preview: 'Move here: 2 AP' }));

    expect(selectSquad(store.getState())).toBe(before);
  });

  it('replaces only the units that changed', () => {
    const store = createGameStore();
    store.getState().setSnapshot(snapshot());
    const before = selectSquad(store.getState());

    const hurt = snapshot().squad.map((u) => (u && u.id === 'player-3' ? { ...u, hp: 4 } : u));
    store.getState().setSnapshot(snapshot({ squad: hurt }));
    const after = selectSquad(store.getState());

    expect(after).not.toBe(before);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[2]?.hp).toBe(4);
    expect(after[3]).toBe(before[3]);
  });

  it('handles a unit going down (a null slot) and a squad that changes length', () => {
    const base = snapshot();
    const down = shareUnchanged(base, snapshot({ squad: [base.squad[0], base.squad[1], null, base.squad[3]] }));
    expect(down.squad[2]).toBeNull();
    expect(down.squad[0]).toBe(base.squad[0]);

    const shorter = shareUnchanged(base, snapshot({ squad: [base.squad[0]] }));
    expect(shorter.squad).toHaveLength(1);
  });

  it('returns the new snapshot as is when there is no previous one', () => {
    const first = snapshot();
    expect(shareUnchanged(null, first)).toBe(first);
  });
});

describe('commands and the bridge', () => {
  it('forwards intents to the attached scene', () => {
    const store = createGameStore();
    const bridge = fakeBridge();
    store.getState().attach(bridge);

    const intent: InputIntent = { type: 'panBy', dx: 5, dy: -5 };
    store.getState().send(intent);

    expect(bridge.dispatch).toHaveBeenCalledWith(intent);
  });

  it('turns each HUD command into the same intent a key or gesture would send', () => {
    const store = createGameStore();
    const bridge = fakeBridge();
    store.getState().attach(bridge);
    const sent = (): InputIntent[] => bridge.dispatch.mock.calls.map((call) => call[0]);

    store.getState().selectUnit(2);
    store.getState().moveCursor(1, 0);
    store.getState().moveCursor(0, -1);
    store.getState().confirm();
    store.getState().cycleUnit();
    store.getState().cycleUnit(-1);
    store.getState().cancel();
    store.getState().overwatch();
    store.getState().endTurn();
    store.getState().zoomIn();
    store.getState().zoomOut();
    store.getState().resetCamera();

    expect(sent()).toEqual([
      { type: 'selectUnit', index: 2 },
      { type: 'moveCursor', dx: 1, dy: 0 },
      { type: 'moveCursor', dx: 0, dy: -1 },
      { type: 'confirm' },
      { type: 'cycleUnit', direction: 1 },
      { type: 'cycleUnit', direction: -1 },
      { type: 'cancel' },
      { type: 'overwatch' },
      { type: 'endTurn' },
      { type: 'zoomBy', factor: KEY_ZOOM_FACTOR },
      { type: 'zoomBy', factor: 1 / KEY_ZOOM_FACTOR },
      { type: 'resetCamera' },
    ]);
  });

  it('asks the scene to restart', () => {
    const store = createGameStore();
    const bridge = fakeBridge();
    store.getState().attach(bridge);

    store.getState().restart();

    expect(bridge.restart).toHaveBeenCalledTimes(1);
  });

  it('does nothing, and does not throw, when no scene is attached', () => {
    const state = createGameStore().getState();
    expect(() => {
      state.send({ type: 'endTurn' });
      state.restart();
      state.selectUnit(0);
    }).not.toThrow();
  });

  it('forgets the scene and the snapshot on detach', () => {
    const store = createGameStore();
    const bridge = fakeBridge();
    store.getState().attach(bridge);
    store.getState().setSnapshot(snapshot());

    store.getState().detach();
    store.getState().send({ type: 'endTurn' });

    expect(store.getState().snapshot).toBeNull();
    expect(store.getState().bridge).toBeNull();
    expect(bridge.dispatch).not.toHaveBeenCalled();
  });

  it('keeps working after a remount (detach, then attach a new scene)', () => {
    const store = createGameStore();
    const first = fakeBridge();
    const second = fakeBridge();

    store.getState().attach(first);
    store.getState().detach();
    store.getState().attach(second);
    store.getState().endTurn();

    expect(first.dispatch).not.toHaveBeenCalled();
    expect(second.dispatch).toHaveBeenCalledWith({ type: 'endTurn' });
  });
});

describe('settings', () => {
  it('starts with the default settings, or the ones it is given', () => {
    expect(createGameStore().getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(selectFog(createGameStore().getState())).toBe(true);
    expect(selectFog(createGameStore({ settings: { fog: false } }).getState())).toBe(false);
  });

  it('does not share the defaults object with the store', () => {
    const store = createGameStore();
    store.getState().setFog(false);
    expect(DEFAULT_SETTINGS.fog).toBe(true);
    expect(selectFog(createGameStore().getState())).toBe(true);
  });

  it('setFog changes the setting, saves it, and tells the running scene', () => {
    const persist = vi.fn();
    const store = createGameStore({ persist });
    const bridge = fakeBridge();
    store.getState().attach(bridge);
    bridge.setFog.mockClear(); // attach itself syncs the scene once

    store.getState().setFog(false);

    expect(selectFog(store.getState())).toBe(false);
    expect(persist).toHaveBeenCalledWith({ fog: false });
    expect(bridge.setFog).toHaveBeenCalledWith(false);

    store.getState().setFog(true);
    expect(selectFog(store.getState())).toBe(true);
    expect(persist).toHaveBeenLastCalledWith({ fog: true });
    expect(bridge.setFog).toHaveBeenLastCalledWith(true);
  });

  it('does nothing when the setting already has that value', () => {
    const persist = vi.fn();
    const store = createGameStore({ persist });
    const bridge = fakeBridge();
    store.getState().attach(bridge);
    bridge.setFog.mockClear();

    store.getState().setFog(true); // already on

    expect(persist).not.toHaveBeenCalled();
    expect(bridge.setFog).not.toHaveBeenCalled();
  });

  it('still saves the choice when no scene is attached', () => {
    const persist = vi.fn();
    const store = createGameStore({ persist });

    expect(() => store.getState().setFog(false)).not.toThrow();
    expect(persist).toHaveBeenCalledWith({ fog: false });
  });

  it('gives a scene that attaches later the current setting', () => {
    const store = createGameStore({ settings: { fog: false } });
    const bridge = fakeBridge();

    store.getState().attach(bridge);

    expect(bridge.setFog).toHaveBeenCalledWith(false);
  });

  it('keeps the settings when the scene goes away, so the next match uses them', () => {
    const store = createGameStore();
    store.getState().attach(fakeBridge());
    store.getState().setFog(false);

    store.getState().detach();
    const next = fakeBridge();
    store.getState().attach(next);

    expect(selectFog(store.getState())).toBe(false);
    expect(next.setFog).toHaveBeenCalledWith(false);
  });
});