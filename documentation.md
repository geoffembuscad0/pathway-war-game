# Pathway War Game: MVP Specification

> Working title. This is an original game *inspired by* the turn-based tactics genre (including N-Gage's *Pathway to Glory*). It uses no assets, names, maps, or code from that game.

**Status:** MVP design locked. Engine implementation in progress.

---

## 1. Scope

A single-player, turn-based tactical skirmish on one hand-authored map. The player commands a squad against a CPU-controlled squad. The player wins by eliminating all enemy units.

### In scope (MVP)

- One 16×12 square-grid map
- Two unit roles: Rifleman, Sniper
- Actions: move, shoot, overwatch, end turn
- Terrain: open, cover, wall
- Line of sight, hit-chance calculation, seeded RNG
- CPU opponent (scored-action AI)
- Win / lose condition: eliminate all enemies
- Main menu and play screens

### Out of scope (post-MVP)

- Multiplayer of any kind (the game is single-player only, by design)
- Fog of war (engine exposes `canSee()` so it can be enabled later)
- Undo, save/load, campaign, XP and promotions
- Grenades, medics, engineers, prone stance, suppression
- Difficulty levels, audio, additional maps

---

## 2. Tech stack and responsibilities

| Layer | Technology | Responsibility |
|---|---|---|
| Project framework | Next.js (App Router, TypeScript) | Routing, pages, layout, controllers, future API routes |
| Renderer | PixiJS v8 | Board, units, highlights, animations, input |
| Game rules | Plain TypeScript (`src/engine`) | State, rules, pathfinding, CPU. No React or Pixi imports |
| UI state | Zustand | Bridge between engine, Pixi, and the React HUD |
| Tests | Vitest | Unit tests for the engine and CPU |

### Core data flow

```
Input (Pixi click / HUD button)
   → Action
   → engine.applyAction(state, action)
   → { newState, events[] }
   → store updates state
   → Pixi animates events, React HUD re-renders
```

The CPU produces `Action[]` through the same `Controller` interface as the player.

### Key architecture rules

1. The engine never imports React or Pixi.
2. `GameState` is treated as immutable: `applyAction` returns a new state.
3. The renderer only reads state and plays events; it never mutates state.
4. Pixi is client-only: mount it in a client component, initialise in an effect, and load it with `next/dynamic` and `ssr: false`.

---

## 3. Project structure

```
src/
├─ app/
│  ├─ page.tsx              # main menu
│  └─ play/
│     ├─ page.tsx           # server component wrapper
│     └─ PlayClient.tsx     # client component, dynamic-loads GameCanvas
├─ components/
│  └─ GameCanvas.tsx        # mounts the Pixi Application
├─ engine/
│  ├─ types.ts
│  ├─ Balance.ts            # all tunable numbers (unit stats, AP costs, hit chance)
│  ├─ Grid.ts               # terrain table, grid helpers, ASCII map parser
│  ├─ Rng.ts                # seeded random numbers
│  ├─ GameState.ts          # initial state, lookups, immutable updates
│  ├─ maps/
│  │  └─ skirmish01.ts
│  ├─ Visibility.ts         # (planned) line of sight, canSee
│  ├─ Combat.ts             # (planned) hit chance, shooting
│  ├─ Pathfinding.ts        # (planned)
│  ├─ TurnManager.ts        # (planned)
│  └─ ai/
│     └─ CpuController.ts   # (planned)
├─ renderer/
│  ├─ Game.ts               # (planned) Pixi scene and board view
│  └─ input/
│     ├─ InputIntent.ts     # shared vocabulary of input intents
│     ├─ KeyBindings.ts     # which key does what
│     ├─ KeyboardInput.ts   # keyboard DOM listener
│     ├─ GestureRecognizer.ts  # pure mouse and multi-touch gesture logic
│     ├─ PointerInput.ts    # pointer DOM listener
│     └─ InputManager.ts    # single entry point, lock support
└─ store/
   └─ gameStore.ts          # Zustand store
public/
└─ assets/{sprites,tiles,audio}
```

---

## 4. Map

- Size: **16 columns × 12 rows**, defined as `tiles[y][x]`.
- Hand-authored for the MVP. Player spawns on the left, CPU on the right.

| Tile | Move cost | Blocks line of sight | Effect |
|---|---|---|---|
| `open` | 1 | No | None |
| `cover` | 2 | No | Target standing here gets **−25%** hit chance |
| `wall` | Impassable | Yes | None |

Units cannot share a tile. Tiles occupied by units are impassable for movement but do not block line of sight.

---

## 5. Units

Each side starts with **4 units**: 3 Riflemen and 1 Sniper.

| Stat | Rifleman | Sniper |
|---|---|---|
| Max HP | 10 | 8 |
| Max AP | 4 | 4 |
| Accuracy | 70% | 85% |
| Damage | 3 | 6 |
| Sight range (tiles) | 8 | 12 |
| Best range (tiles) | 5 | 10 |

All values are starting points to be tuned during playtesting and live in one stats table (`UnitStats`).

---

## 6. Actions and rules

### Turn structure

- The game alternates **phases**: player phase, then CPU phase.
- At the start of a side's phase, all of its units reset to full AP and any overwatch from the previous round is cleared.
- A phase ends when the side issues `endTurn` (the CPU ends automatically when no useful actions remain).

### Actions

| Action | AP cost | Rules |
|---|---|---|
| Move | Terrain cost per tile entered | Path must be contiguous, unblocked, and affordable. Cardinal movement only (4-direction). |
| Shoot | 2 | Needs line of sight and distance ≤ sight range. May shoot more than once per turn if AP allows. |
| Overwatch | 2 | Ends that unit's turn (remaining AP set to 0). See below. |
| End turn | 0 | Passes the phase to the other side. |

### Overwatch

A unit on overwatch takes **one reaction shot** at any enemy that moves into its line of sight and sight range, at a **−10%** hit modifier. Once it fires, overwatch is spent. Reaction shots resolve per step of the mover's path, so a unit can be interrupted mid-move.

### Hit chance

```
hit% = accuracy
     − 5 × max(0, distance − bestRange)
     − (target on cover tile ? 25 : 0)
     − (reaction shot ? 10 : 0)

hit% is clamped to [5, 95]
```

Distance is Chebyshev distance (`max(|dx|, |dy|)`). On a hit, the target loses HP equal to the shooter's damage. At 0 HP the unit is removed.

### Line of sight

Computed with a Bresenham-style line between tile centres. A `wall` tile on the line blocks sight. The function is symmetric for the MVP (if A sees B, B sees A).

### Victory

- A side with no units remaining loses.
- The winner is stored in `GameState.winner`, and a `gameOver` event is emitted.

---

## 7. Randomness

A seeded PRNG (e.g. mulberry32) drives all rolls. The seed is stored in `GameState.rngSeed` and advances with each roll. Benefits: reproducible bugs, deterministic CPU tests, and future replay support.

---

## 8. Engine API (planned)

```ts
applyAction(state: GameState, action: Action): ActionResult
getReachableTiles(state: GameState, unitId: string): Map<string, number>  // key "x,y" → cost
getShootTargets(state: GameState, unitId: string): Unit[]
canSee(state: GameState, from: Pos, to: Pos, sightRange: number): boolean
hitChance(state: GameState, attacker: Unit, target: Unit, reaction?: boolean): number
createInitialState(seed: number): GameState
```

Types are defined in `src/engine/types.ts` (`Side`, `TileType`, `Role`, `Pos`, `Unit`, `UnitStats`, `Action`, `GameEvent`, `GameState`, `ActionResult`, `Controller`).

---

## 9. CPU opponent (MVP)

The CPU implements `Controller.takeTurn(state, side): Action[]`.

**Algorithm (scored-action / utility AI):**

1. For each CPU unit with AP, generate every legal action (reachable moves, shots, overwatch).
2. Score each action.
3. Pick from the top 2 scores (small randomness for variety) and apply it to a working copy of the state.
4. Repeat until no unit has useful actions left, then emit `endTurn`.

**Scoring factors:**

| Factor | Effect |
|---|---|
| Expected damage on a shot | Positive |
| Kill available | Large bonus |
| Target threat (sniper > rifleman) | Positive |
| Destination is a cover tile | Positive |
| Destination exposed to enemy line of sight | Negative |
| Distance to nearest enemy (when nothing to shoot) | Slight pull toward the enemy |
| Overwatch when no target and no safe advance | Fallback choice |

The CPU only targets units it has line of sight to (`canSee`), even with fog of war off, so it does not feel like it is cheating.

**Presentation:** the CPU computes its whole turn instantly, but the renderer plays back events one at a time with short delays so the player can follow.

---

## 10. UI

### Pages (Next.js)

- `/`: main menu (Start Skirmish, How to Play)
- `/play`: the game

### HUD (React, over the Pixi canvas)

- Selected unit panel: role, HP, AP
- Hit-chance preview when hovering a valid target
- Buttons: Overwatch, End Turn
- Turn / phase indicator
- Win / lose overlay with Restart

### Board (Pixi)

- Tile grid with distinct visuals for open, cover, wall
- Unit sprites with side colours and HP bars
- Highlights: reachable tiles, shootable targets, selected unit
- Event animations: move along path, shot flash, hit/miss popup, death

MVP visuals use simple shapes (`Graphics`) in place of sprite art.

### Controls

The game is playable with a keyboard on computers and with multi-touch on phones and tablets. All devices produce the same `InputIntent` values (see `src/renderer/input/InputIntent.ts`), so game code never cares which device is used, and the HUD buttons use the same path.

| Action | Keyboard | Mouse | Touch |
|---|---|---|---|
| Select a unit | `1`-`4`, or `Q` / `E` for previous / next | Click the unit | Tap the unit |
| Move or shoot | Arrow keys to aim the cursor, `Enter` or `Space` to confirm | Click the tile or enemy | Tap to preview, tap the same spot again to confirm |
| Cancel / deselect | `Esc` | Right-click | Two-finger tap |
| Overwatch | `O` | HUD button | HUD button |
| End turn | `T` | HUD button | HUD button |
| Pan camera | `W` `A` `S` `D` | Drag | One- or two-finger drag |
| Zoom | `+` / `-` | Wheel or trackpad pinch | Pinch |
| Reset camera | `0` | HUD button | HUD button |
| Inspect unit or tile | Shown at the cursor | Hover | Long-press |

Design rules:

- **Everything is reachable on every device.** Keyboard shortcuts for Overwatch, End Turn, Cancel, unit cycling and camera reset each have an on-screen HUD button, so touch players are never missing a command.
- **Touch previews before it commits.** There is no hover on touch, so the first tap on a tile shows the path or hit chance and the second tap confirms. This prevents accidental moves and shots.
- **Keys use physical positions** (`event.code`), so WASD works on AZERTY and other layouts.
- **Browser and OS shortcuts are never hijacked** (Ctrl, Cmd and Alt combinations are ignored), keys are ignored while typing in a form field, and `Tab` is left free for normal keyboard navigation.
- **Input locks during the CPU turn.** Orders are ignored, but panning, zooming, hovering and inspecting still work.
- **Touch gestures are tuned in one place** (`GESTURE` in `GestureRecognizer.ts`): tap wobble tolerance, long-press time, and two-finger tap time.
- **The canvas disables the browser's own touch handling** (`touch-action: none`) so scrolling and page zoom do not fight the game's gestures.

---

## 11. Build order

1. `types.ts`: shared types
2. `GameState.ts`: map, units, seeded RNG, `canSee`, `hitChance`, `applyAction`
3. `TurnManager.ts`: phases, AP reset, win check
4. `Pathfinding.ts`: A* with terrain cost and reachable-tiles query
5. `Game.ts` (Pixi): grid, units, highlights, click handling
6. `gameStore.ts` and the HUD
7. `CpuController.ts`: simple version (move toward and shoot nearest), then scoring

---

## 12. Testing

Vitest unit tests for the engine, run without a browser:

- Movement cost and path validation
- Line of sight against walls
- Hit-chance clamping, range penalty, cover and reaction modifiers
- Overwatch triggering mid-path
- AP reset and phase switching
- Win detection
- Seeded RNG determinism
- CPU legality: it never returns an illegal action, and it terminates

---

## 13. Definition of done (MVP)

- [ ] A full match can be played from menu to win/lose screen
- [ ] All actions and rules in section 6 work as specified
- [ ] The CPU takes complete, legal turns and plays recognisably sensibly
- [ ] Engine tests pass (`npm test`)
- [ ] No console errors in React Strict Mode (Pixi mounts and destroys cleanly)
- [ ] `npm run build` succeeds