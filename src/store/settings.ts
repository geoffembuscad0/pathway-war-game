/**
 * settings.ts
 *
 * Player settings that survive a page reload.
 *
 * Plain TypeScript, no React, and the storage is passed in, so all of it can be
 * tested without a browser. The browser's localStorage is only the default.
 *
 * Reading is forgiving on purpose: a missing, corrupted or hand-edited value
 * never breaks the game, it just falls back to the default for that setting.
 * Saving is best effort: if the browser refuses (private mode, storage full),
 * the setting still applies for this visit.
 *
 * To add a setting: add it to GameSettings and DEFAULT_SETTINGS, read it in
 * parseSettings, and give it a command in gameStore.ts.
 */

export interface GameSettings {
  /** Fog of war: dim the tiles your squad cannot see and hide the enemies standing on them. */
  fog: boolean;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = { fog: true };

export const SETTINGS_KEY = 'pathway-war-game:settings';

/** The two localStorage methods this file uses. */
export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Turns stored text into settings. Anything unreadable becomes the default for that setting. */
export function parseSettings(raw: string | null): GameSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };

  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return { ...DEFAULT_SETTINGS };

    const record = data as Record<string, unknown>;
    return { fog: typeof record.fog === 'boolean' ? record.fog : DEFAULT_SETTINGS.fog };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function loadSettings(storage: SettingsStorage | null = browserStorage()): GameSettings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    return parseSettings(storage.getItem(SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings, storage: SettingsStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full disk: the setting still applies until the page is closed.
  }
}

/** localStorage, or null on the server and in browsers that block it. */
function browserStorage(): SettingsStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}