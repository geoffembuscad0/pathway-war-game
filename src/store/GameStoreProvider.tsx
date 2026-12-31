'use client';

import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useStore } from 'zustand';
import { createGameStore } from './gameStore';
import { loadSettings, saveSettings } from './settings';
import type { GameStore, GameStoreState } from './gameStore';

const GameStoreContext = createContext<GameStore | null>(null);

/**
 * Creates one game store for everything inside it and provides it to the HUD.
 * Mount it around the match screen; each mount gets a fresh store, which starts
 * from the settings the player saved earlier and saves any change to them.
 */
export function GameStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createGameStore({ settings: loadSettings(), persist: saveSettings }));
  return <GameStoreContext value={store}>{children}</GameStoreContext>;
}

/** The raw store, for plumbing that must not re-render (GameCanvas wires the scene to it). */
export function useGameStoreApi(): GameStore {
  const store = useContext(GameStoreContext);
  if (!store) throw new Error('useGameStoreApi must be used inside <GameStoreProvider>');
  return store;
}

/** Subscribes to one slice of the store. Pass a selector from gameStore.ts, or write your own. */
export function useGameStore<T>(selector: (state: GameStoreState) => T): T {
  return useStore(useGameStoreApi(), selector);
}