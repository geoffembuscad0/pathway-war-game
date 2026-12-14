# Pathway War Game: MVP Specification

> Working title. This is an original game *inspired by* the turn-based tactics genre (including N-Gage's *Pathway to Glory*). It uses no assets, names, maps, or code from that game.

**Status:** MVP design locked. Core rules (map, line of sight, combat, pathfinding) and the input layer are written. Turn handling, rendering, UI and the CPU are next.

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
- Fog of war (the engine exposes `canSee()` so it can be enabled later)
- Undo, save/load, campaign, XP and promotions
- Grenades, medics, engineers, prone stance, suppression
- Difficulty levels, audio, additional maps

---

## 2. Tech stack and responsibilities

| Layer | Technology | Responsibility |
|---|---|---|
| Project framework | Next.js 16 (App Router, TypeScript) | Routing, pages, layouts, metadata, fonts, controllers, future API routes |
| Renderer | PixiJS v8 | Board, units, highlights, animations, camera |
| Input | Plain TypeScript (`src/renderer/input`) | Keyboard, mouse and touch, all turned into `InputIntent` values |
| Game rules | Plain TypeScript (`src/engine`) | State, rules, pathfinding, CPU. No React or Pixi imports |
| UI state | Zustand | Bridge between engine, Pixi, and the React HUD |
| Styling | Tailwind CSS 4 | Menu and HUD |
| Tests | Vitest | Unit tests for the engine and input logic |

### Making the most of Next.js

- Pages and layouts are Server Components by default. Only the game screen and HUD are client components.
- The menu and How to Play content are static, so they load before any game code.
- `PlayClient.tsx` loads the canvas with `next/dynamic` and `ssr: false`, which keeps PixiJS out of the server render and the menu bundle.
- Use the Metadata API for titles and descriptions, `next/font` for fonts, and `next/link` for navigation.
- `cacheComponents` and `partialPrefetching` are enabled in `next.config.ts`. Read the guides in `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`).

### Making the most of PixiJS

- One `Application`, created in an effect and destroyed on unmount.
- Separate `Container` layers for terrain, highlights, units and effects, inside one world container that the camera pans and zooms.
- `Graphics` for MVP shapes, `Text` for hit/miss popups, and the `Ticker` for animations.
- `autoDensity` and device pixel ratio resolution for sharp rendering on phones.
- `Assets` for loading sprites when art replaces the shapes.

### Core data flow

```
Keyboard / mouse / touch / HUD button
   → InputIntent (InputManager)
   → Action
   → applyAction(state, action)
   → { state, events[], error? }
   → store updates state
   → Pixi animates events, React HUD re-renders
```

The CPU produces `Action[]` through the `Controller` interface, and its actions go through the same `applyAction`.

### Key architecture rules

1. The engine never imports React or Pixi.
2. `GameState` is treated as immutable: every change returns a new state.
3. The renderer only reads state and plays events; it never mutates state.
4. Pixi is client-only.

---

## 3. Project structure

```
src/
├─ app/
│  ├─ layout.tsx               # root layout (still starter metadata)
│  ├─ globals.css
│  ├─ page.tsx                 # main menu (still the starter template)
│  └─ play/                    # (planned)
│     ├─ page.tsx              # server component wrapper
│     └─ PlayClient.tsx        # client component, dynamic-loads GameCanvas
├─ components/
│  └─ GameCanvas.tsx           # (planned) mounts the Pixi Application
├─ engine/
│  ├─ types.ts                 # shared types
│  ├─ Balance.ts               # tunable numbers (unit stats, AP costs, hit chance)
│  ├─ Grid.ts                  # terrain table, grid helpers, ASCII map parser
│  ├─ Rng.ts                   # seeded random numbers
│  ├─ GameState.ts             # initial state, lookups, immutable updates
│  ├─ maps/skirmish01.ts
│  ├─ Visibility.ts            # line of sight, canSee
│  ├─ Combat.ts                # hit chance, shooting
│  ├─ Pathfinding.ts           # reachable tiles, routes, path validation
│  ├─ TurnManager.ts           # (planned) applyAction, phases, win check
│  └─ ai/CpuController.ts      # (planned)
├─ renderer/
│  ├─ Game.ts                  # (planned) Pixi scene and board view
│  └─ input/
│     ├─ InputIntent.ts        # shared vocabulary of input intents
│     ├─ KeyBindings.ts        # which key does what
│     ├─ KeyboardInput.ts      # keyboard DOM listener
│     ├─ GestureRecognizer.ts  # pure mouse and multi-touch gesture logic
│     ├─ PointerInput.ts       # pointer DOM listener
│     └─ InputManager.ts       # single entry point, lock support
└─ store/
   └─ gameStore.ts             # (planned) Zustand store
public/
└─ assets/{sprites,tiles,audio}   # (planned)
```

---

## 4. Map

- Size: **16 columns × 12 rows**, stored as `tiles[y][x]`.
- Hand-authored as ASCII in `maps/skirmish01.ts`, mirrored left-to-right. Player spawns on the left, CPU on the right.
- The parser rejects uneven rows, unknown characters, wrong role counts and spawns sealed off by walls.

| Tile | Symbol | Move cost | Blocks line of sight | Effect |
|---|---|---|---|---|
| `open` | `.` | 1 | No | None |
| `cover` | `c` | 2 | No | Target standing here gets **−25%** hit chance |
| `wall` | `#` | Impassable | Yes | None |

`P` and `E` mark player and CPU spawns on open tiles.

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

All values are starting points for playtesting and live in `UNIT_STATS` in `Balance.ts`.

---

## 6. Actions and rules

### Turn structure

- The game alternates **phases**: player phase, then CPU phase. The player moves first.
- At the start of a side's phase, its units reset to full AP and their overwatch is cleared.
- A phase ends when the side issues `endTurn` (the CPU does so when no useful actions remain).

### Actions

| Action | AP cost | Rules |
|---|---|---|
| Move | Terrain cost per tile entered | 4-direction path, one tile at a time, within AP. Walls and other units (friend or foe) cannot be entered or passed through. |
| Shoot | 2 | Needs line of sight and distance ≤ sight range. May repeat if AP allows. No friendly fire. |
| Overwatch | 2 | Ends that unit's turn (remaining AP set to 0). See below. |
| End turn | 0 | Passes the phase to the other side. |

Only the active side may act, and nothing may act once there is a winner. An illegal action changes nothing and returns an `error`.

### Overwatch

A unit on overwatch takes **one reaction shot** at an enemy that moves into its line of sight and sight range, at a **−10%** hit modifier. It costs no AP when fired, and overwatch is then spent. Reaction shots resolve per step of the mover's path, so a unit can be stopped mid-move. The mover pays AP only for the steps taken.

### Hit chance

```
hit% = accuracy
     − 5 × max(0, distance − bestRange)
     − (target on cover tile ? 25 : 0)
     − (reaction shot ? 10 : 0)

hit% is clamped to [5, 95]
```

Distance is Chebyshev distance (`max(|dx|, |dy|)`). Every shot rolls the dice exactly once. On a hit, the target loses HP equal to the shooter's damage. At 0 HP the unit is removed.

### Line of sight

A Bresenham line is traced between tile centres. A `wall` tile on the line blocks sight; the two end tiles never block, and units never block. The line is always traced from the same end, so visibility is symmetric (if A sees B, B sees A).

### Victory

- A side with no units remaining loses.
- The winner is stored in `GameState.winner`, and a `gameOver` event is emitted.

---

## 7. Randomness

A seeded PRNG (mulberry32, `Rng.ts`) drives all rolls. The seed is stored in `GameState.rngSeed` and advances with each roll. This gives reproducible bugs, deterministic CPU tests and future replay support.

---

## 8. Engine API

Types are defined in `src/engine/types.ts`.

### Implemented

```ts
// GameState.ts
createInitialState(seed: number, mapDef?: MapDefinition): GameState
getUnit / requireUnit / unitAt / unitsOf / getTile / statsOf
updateUnit / removeUnit / setRngSeed          // each returns a new state

// Visibility.ts
hasLineOfSight(tiles, from: Pos, to: Pos): boolean
canSee(state, from: Pos, to: Pos, sightRange: number): boolean
visibleEnemiesOf(state, viewer: Unit): Unit[]

// Combat.ts
hitChance(state, attacker: Unit, target: Unit, reaction?: boolean): number
hitChanceBreakdown(state, attacker, target, reaction?): HitChanceBreakdown
expectedDamage(state, attacker, target, reaction?): number
getShootTargets(state, unitId: string): Unit[]
checkShot(state, attacker, target, reaction?): string | null
performShot(state, attackerId, targetId, reaction?): ActionResult

// Pathfinding.ts
getReachableTiles(state, unitId, budget?): Map<string, number>  // "x,y" → AP cost
findPath(state, unitId, to: Pos, budget?): Pos[] | null         // excludes start tile
checkPath(state, unitId, path: Pos[]): string | null
pathCost(state, path: Pos[]): number
```

### Planned (`TurnManager.ts`)

```ts
applyAction(state: GameState, action: Action): ActionResult
```

It checks turn ownership, walks move paths step by step, resolves reaction shots, switches phases and detects victory. A move interrupted by a reaction shot emits `moved` up to that step, then `shot`, then `moved` for the rest.

---

## 9. CPU opponent (MVP)

The CPU implements `Controller.takeTurn(state, side): Action[]`.

**Algorithm (scored-action / utility AI):**

1. For each CPU unit with AP, generate every legal action (reachable moves, shots, overwatch).
2. Score each action.
3. Pick from the top 2 scores (small randomness for variety) and apply it to a working copy of the state.
4. Repeat until no unit has useful actions left, then emit `endTurn`.

| Factor | Effect |
|---|---|
| Expected damage on a shot | Positive |
| Kill available | Large bonus |
| Target threat (sniper > rifleman) | Positive |
| Destination is a cover tile | Positive |
| Destination exposed to enemy line of sight | Negative |
| Distance to nearest enemy (when nothing to shoot) | Slight pull toward the enemy |
| Overwatch when no target and no safe advance | Fallback choice |

The CPU only targets units it can see (`canSee`), even with fog of war off.

**Presentation:** the CPU computes its whole turn instantly, but the renderer plays back events one at a time with short delays so the player can follow.

---

## 10. UI

### Pages (Next.js)

- `/`: main menu (Start Skirmish, How to Play)
- `/play`: the game

### HUD (React, over the Pixi canvas)

- Selected unit panel: role, HP, AP
- Hit-chance preview for a valid target
- Buttons: Overwatch, End Turn, Cancel, previous / next unit, Reset camera
- Turn / phase indicator
- Win / lose overlay with Restart

### Board (Pixi)

- Tile grid with distinct visuals for open, cover, wall
- Units with side colours and HP bars
- Highlights: reachable tiles, shootable targets, selected unit, keyboard cursor
- Event animations: move along path, shot flash, hit/miss popup, death

MVP visuals use simple shapes (`Graphics`) in place of sprite art.

### Controls

All devices produce the same `InputIntent` values, so game code never cares which device is used, and HUD buttons use the same path.

| Action | Keyboard | Mouse | Touch |
|---|---|---|---|
| Select a unit | `1`-`4`, or `Q` / `E` | Click the unit | Tap the unit |
| Move or shoot | Arrow keys to aim, `Enter` or `Space` to confirm | Click the tile or enemy | Tap to preview, tap the same spot again to confirm |
| Cancel / deselect | `Esc` | Right-click | Two-finger tap |
| Overwatch | `O` | HUD button | HUD button |
| End turn | `T` | HUD button | HUD button |
| Pan camera | `W` `A` `S` `D` | Drag | One- or two-finger drag |
| Zoom | `+` / `-` | Wheel or trackpad pinch | Pinch |
| Reset camera | `0` | HUD button | HUD button |
| Inspect unit or tile | Shown at the cursor | Hover | Long-press |

Design rules:

- **Everything is reachable on every device.**
- **Touch previews before it commits**, which prevents accidental moves and shots.
- **Keys use physical positions** (`event.code`), so WASD works on AZERTY and other layouts.
- **Browser and OS shortcuts are never hijacked**, keys are ignored while typing in a form field, and `Tab` stays free.
- **Input locks during the CPU turn.** Panning, zooming, hovering, inspecting and camera reset still work.
- **Touch gestures are tuned in one place** (`GESTURE` in `GestureRecognizer.ts`).
- **The canvas disables the browser's own touch handling** (`touch-action: none`).

---

## 11. Build order

- [x] `types.ts`, `Balance.ts`, `Grid.ts`, `Rng.ts`, `GameState.ts`, first map
- [x] Input layer (keyboard, mouse, touch)
- [x] `Visibility.ts`
- [x] `Combat.ts`
- [x] `Pathfinding.ts` (cheapest-first Dijkstra search, simpler than A* for small AP budgets)
- [ ] `TurnManager.ts`: `applyAction`, phases, AP reset, win check
- [ ] `/` menu and `/play` route
- [ ] `GameCanvas.tsx` and `Game.ts`: grid, units, highlights, camera, input handling
- [ ] `gameStore.ts` and the HUD
- [ ] `CpuController.ts`: simple version (move toward and shoot nearest), then scoring

---

## 12. Testing

Vitest unit tests run without a browser.

**Written:** `GameState` and RNG, `Grid`, `Visibility`, `Combat`, `Pathfinding`, `GestureRecognizer`, `KeyBindings`.

**To add:**

- Overwatch triggering mid-path
- AP reset and phase switching
- Win detection
- CPU legality: it never returns an illegal action, and it terminates

---

## 13. Definition of done (MVP)

- [ ] A full match can be played from menu to win/lose screen
- [ ] All actions and rules in section 6 work as specified
- [ ] The CPU takes complete, legal turns and plays recognisably sensibly
- [ ] Engine tests pass (`npm run test:run`)
- [ ] No console errors in React Strict Mode (Pixi mounts and destroys cleanly)
- [ ] `npm run build` succeeds