# Pathway War Game: MVP Specification

> Working title. This is an original game *inspired by* the turn-based tactics genre (including N-Gage's *Pathway to Glory*). It uses no assets, names, maps, or code from that game.

**Status:** MVP playable from menu to victory screen. Built: the full rules engine, the input layer, the main menu, a How to Play slideshow with a Pixi parallax backdrop, a loading screen with a preloader, the Pixi game scene with fog of war (switchable in a Settings dialog and remembered between visits), a Zustand game store, a handheld-console layout with on-screen controls (a D-pad and WATCH / NEXT / BACK / ACT in an upside-down T, plus END TURN and VIEW) and a keyboard map for them, and two CPU opponents (simple and scoring). Still open: sprite art and audio, balance tuning from playtests, a dedicated landscape-phone layout, and the post-MVP list below.

---

## 1. Scope

A single-player, turn-based tactical skirmish on one hand-authored map. The player commands a squad against a CPU-controlled squad. The player wins by eliminating all enemy units.

### In scope (MVP)

- One 16×12 square-grid map
- Two unit roles: Rifleman, Sniper
- Actions: move, shoot, overwatch, end turn
- Terrain: open, cover, wall
- Line of sight, hit-chance calculation, seeded RNG
- Fog of war: a dimmed layer over the tiles your units cannot see, with enemies there hidden
- Settings dialog: fog of war on / off, remembered in the browser
- CPU opponent (scored-action AI)
- Win / lose condition: eliminate all enemies
- Main menu and play screens

### Out of scope (post-MVP)

- Multiplayer of any kind (the game is single-player only, by design)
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
| UI state | Zustand (one store per match screen) | Bridge between the Pixi scene and the React screens and control deck (`store/gameStore.ts`) |
| Styling | Tailwind CSS 4 | Menu and HUD |
| Tests | Vitest | Unit tests for the engine and input logic |

### Making the most of Next.js

- Pages and layouts are Server Components by default. Only the slideshow, the loading flow and the game screen with its HUD are client components.
- The menu is static, so it loads before any game code. `/how-to-play` is a Server Component that builds the slides from the engine's own numbers (`content/rules.ts`), so the rules page updates itself when the balance changes. Only the slideshow itself (`HowToPlayClient.tsx`) runs in the browser.
- `/play` is a client-driven start-up. `PlayClient.tsx` shows a loading screen, runs `preloadGame()` (fonts, the Pixi `Assets` cache, the game screen code through a dynamic `import()`, and the initial `GameState`), and only then mounts `GameCanvas`. The code split keeps PixiJS out of the server render and out of the menu bundle.
- `StartLink.tsx` is a normal `next/link` that also starts downloading the game screen when the player hovers, focuses or touches Start skirmish, so the loading screen is usually brief.
- Use the Metadata API for titles and descriptions, `next/font` for fonts, and `next/link` for navigation.
- `cacheComponents` and `partialPrefetching` are enabled in `next.config.ts`. Read the guides in `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`).

### Making the most of PixiJS

- One `Application` per scene (`Game` for the match, `ParallaxBackdrop` for the How to Play page). Each is created in `mount()` and destroyed on unmount. Both stay safe under React Strict Mode by checking a `destroyed` flag after the asynchronous `init`.
- `Game` uses separate `Container` layers for terrain, highlights, units and effects inside one world container that the camera pans and zooms. A separate screen-space `overlay` holds all text (hit chance, popups, phase banners), so it stays sharp at any zoom.
- `Graphics` for the MVP shapes, `Text` for popups, and the `Ticker` for tweens. With reduced motion enabled, tweens jump to their end.
- `autoDensity` and device pixel ratio resolution for sharp rendering on phones.
- `Assets` is wired into the preloader (`GAME_ASSETS` in `renderer/preload.ts`). The list is empty until art replaces the shapes.
- `ParallaxBackdrop` draws four layers (tile grid, walls, cover, units) that move at different speeds, placed with the engine's seeded RNG so the scene looks the same on every visit.

### Core data flow

```
Keyboard / mouse / touch / HUD button
   → InputIntent (InputManager)
   → Game (selection, previews; picks an Action)
   → applyAction(state, action)
   → { state, events[], error? }
   → Game plays the events as animations, then redraws from the new state
   → GameSnapshot → game store → each HUD piece re-renders only if its own slice changed
```

The CPU produces `Action[]` through the `Controller` interface, and its actions go through the same `applyAction`. The scene replays them one at a time with short delays so the player can follow.

### Key architecture rules

1. The engine never imports React or Pixi.
2. `GameState` is treated as immutable: every change returns a new state.
3. The renderer only reads state and plays events; it never mutates state.
4. Pixi is client-only.
5. The React screens and control deck never touch Pixi or the engine. They read the game store and send `InputIntent` values back through its commands, the same ones keys and gestures produce.

---

## 3. Project structure

```
src/
├─ app/
│  ├─ layout.tsx               # root layout, fonts, metadata
│  ├─ globals.css              # Tailwind theme (field, ground, paper, brush, stone, ally, enemy)
│  ├─ page.tsx                 # main menu (Server Component)
│  ├─ how-to-play/page.tsx     # rules slideshow route (Server Component)
│  └─ play/page.tsx            # server wrapper around PlayClient
├─ components/
│  ├─ StartLink.tsx            # link to /play that warms the game screen on hover
│  ├─ PlayClient.tsx           # loading screen -> preloadGame() -> GameCanvas
│  ├─ LoadingScreen.tsx        # the skirmish map deploys as progress rises
│  ├─ GameCanvas.tsx           # console layout: mounts Game (Pixi), the info screen and the control deck
│  ├─ GameHud.tsx              # bottom screen (phase, status, squad) and the game-over dialog
│  ├─ SettingsDialog.tsx       # Settings button and its modal dialog (fog of war switch)
│  ├─ GameController.tsx       # on-screen D-pad, WATCH / NEXT / BACK / ACT, END TURN and VIEW
│  ├─ HowToPlayClient.tsx      # slideshow: swipe, arrow keys, dots
│  └─ ParallaxCanvas.tsx       # mounts the Pixi parallax backdrop
├─ content/
│  └─ rules.ts                 # How to Play slides, built from engine constants
├─ engine/                     # plain TypeScript, no React or Pixi
│  ├─ types.ts                 # shared types
│  ├─ Balance.ts               # tunable numbers (unit stats, AP costs, hit chance, CPU weights)
│  ├─ Grid.ts                  # terrain table, grid helpers, ASCII map parser
│  ├─ Rng.ts                   # seeded random numbers
│  ├─ GameState.ts             # initial state, lookups, immutable updates
│  ├─ maps/skirmish01.ts
│  ├─ Visibility.ts            # line of sight, canSee, fog of war (visibleTilesOf)
│  ├─ Combat.ts                # hit chance, shooting
│  ├─ Pathfinding.ts           # reachable tiles, routes, path validation
│  ├─ TurnManager.ts           # applyAction, phases, overwatch reactions, win check
│  └─ ai/
│     ├─ helpers.ts            # WorkingTurn (plans on a copy), walking-distance field
│     ├─ SimpleCpuController.ts # stage 1: shoot the weakest, walk toward the nearest
│     └─ CpuController.ts      # stage 2: scored-action AI (used by the game)
├─ renderer/
│  ├─ Game.ts                  # Pixi scene: camera, board, units, highlights, animations
│  ├─ preload.ts               # weighted start-up steps with progress
│  ├─ ParallaxBackdrop.tsx     # Pixi parallax layers for the How to Play page
│  └─ input/
│     ├─ InputIntent.ts        # shared vocabulary of input intents
│     ├─ KeyBindings.ts        # PAD_BINDINGS: the one table of console buttons and their keys
│     ├─ KeyboardInput.ts      # keyboard DOM listener
│     ├─ GestureRecognizer.ts  # pure mouse and multi-touch gesture logic
│     ├─ PointerInput.ts       # pointer DOM listener
│     └─ InputManager.ts       # single entry point, lock support
└─ store/
   ├─ gameStore.ts             # per-match store: snapshot, commands, selectors (no React)
   ├─ GameStoreProvider.tsx    # context provider and hooks; loads and saves the settings
   └─ settings.ts              # persisted player settings (pure, storage passed in)
public/
└─ assets/{sprites,tiles,audio}   # (planned, no art yet)
```

Most engine and input modules have a `*.test.ts` file next to them. `Rng.ts` is covered inside `GameState.test.ts`.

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

A Bresenham line is traced between tile centres. A `wall` tile on the line blocks sight; the two end tiles never block, and units never block. The line is always traced from the same end, so line of sight is symmetric: walls hide A from B exactly as they hide B from A. Sight range belongs to each unit, so a Sniper (12 tiles) can see a Rifleman (8) that cannot see it back.

### Fog of war

`visibleTilesOf(state, side)` returns every tile that at least one living unit of `side` can see: inside its sight range and not behind a wall. A unit always sees its own tile. It is the same `canSee` rule that decides who may shoot, so a tile is fogged for you exactly when none of your units could target something standing on it. `unitsHiddenFrom(state, side)` lists the enemy units standing in the fog.

The engine does not hide anything by itself: the rules, the CPU and `applyAction` always see the whole board. Fog is a view concern, applied by `Game.ts`:

- A translucent dark layer (`FOG_ALPHA`, 0.55) covers every tile you cannot see, so the terrain stays readable and is never black.
- Enemy units in the fog are not drawn, and nothing the player can read gives them away. Hover text, previews and highlights treat a hidden enemy as not there, and move highlights are computed on a copy of the state without the hidden enemies. Walking into one fails with "Something is in the way".
- Enemy moves and fights that happen entirely in the fog are not animated, so the CPU phase is faster.
- Vision is recomputed after every action. `new Game({ fog: false })` turns the whole thing off, and `game.setFog(on)` switches it live (the Settings dialog uses it). Switching it off brings back any enemies it was hiding.

### Victory

- A side with no units remaining loses.
- The winner is stored in `GameState.winner`, and a `gameOver` event is emitted.

---

## 7. Randomness

A seeded PRNG (mulberry32, `Rng.ts`) drives all rolls. The seed is stored in `GameState.rngSeed` and advances with each roll. This gives reproducible bugs, deterministic CPU tests and future replay support.

Every new match gets a fresh seed from `randomSeed()` in `renderer/preload.ts` (the engine itself never calls `Math.random()`). The CPU never spends the game's dice while planning: it derives its own small amount of variety from the seed and turn number, so the same position always produces the same CPU turn.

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
visibleTilesOf(state, side: Side): Set<string>   // fog of war: every tile a side can see
unitsHiddenFrom(state, side: Side): Set<string>   // ids of the enemies in the fog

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

### Turn handling (`TurnManager.ts`)

```ts
applyAction(state: GameState, action: Action): ActionResult
```

It checks turn ownership, walks move paths step by step, resolves reaction shots, switches phases and detects victory. A move interrupted by a reaction shot emits `moved` up to that step, then `shot`, then `moved` for the rest. An illegal action returns the original state, no events and an `error` message, so the player, the CPU and the tests all go through one door.

### CPU controllers (`ai/`)

```ts
interface Controller { takeTurn(state: Readonly<GameState>, side: Side): Action[] }

new SimpleCpuController()
new CpuController(overrides?: Partial<CpuWeights>)   // cpu.lastPlan explains each action
```

---

## 9. CPU opponent

Both controllers implement `Controller.takeTurn(state, side): Action[]`. They are side-agnostic, so either one can play either side, which is how the tests play full matches against themselves. The game uses `CpuController`; `SimpleCpuController` stays as an easy opponent and a debugging baseline.

### How a turn is planned

`WorkingTurn` (`ai/helpers.ts`) plans the whole turn on a private copy of the state. Every action goes through `applyAction`, so a plan can only contain legal actions, and the game replays exactly the same results (the dice are seeded). This is not cheating: the CPU chooses from the odds, applies the action, sees what happened, and then chooses again, like a human watching each shot land. The plan always ends with `endTurn`.

### SimpleCpuController (stage 1)

For each unit in id order: shoot the weakest visible enemy while it can, otherwise walk to the reachable tile closest to the nearest enemy (cover wins ties), and stop when no tile gets it any closer. It never uses overwatch and never considers danger.

### CpuController (stage 2, scored-action AI)

1. For each CPU unit with AP, generate every legal action (shots, reachable moves, overwatch).
2. Score each action.
3. Pick the best, or occasionally the runner-up if it scores at least 70% of the best (20% of the time), and apply it to the working copy.
4. Repeat until no action is worth taking (score below `minUseful`), then emit `endTurn`.

| Action | Factors |
|---|---|
| Shoot | Expected damage (hit chance × damage). Bonus for a likely kill, for a sniper target, and for an already wounded target (focus fire) |
| Move | Tiles closer to the nearest enemy (walking distance around walls). Cover gained or lost. Danger removed (expected damage enemies could do on the new tile, compared with now, scaled up for a hurt unit). Penalty for walking into enemy overwatch along the path. Bonus for "I could shoot from there", only if the unit keeps the AP for a shot |
| Overwatch | Fallback when there is no shot and an enemy is within sight range + 4 tiles. Slightly higher when the unit already stands on cover |

- The CPU only targets units it can see (`canSee`), whether fog of war is on or not.
- Fog of war is for the player only. When the CPU decides where to walk it still knows where your squad is, so it never wanders blindly.
- Walking distance comes from a flood fill (`enemyDistanceField`). Straight-line distance made units behind a wall treat going around as a step backwards and caused standoffs.
- From turn 6 the advance weight grows each turn, so two careful sides cannot wait forever.
- Every weight lives in `CPU_AI` in `Balance.ts`. Override a few with `new CpuController({ variety: 0 })`.
- `cpu.lastPlan` keeps the score and reason of every action in the latest turn, which is the quickest way to see why the CPU did something while tuning.
- The CPU is deterministic for a given position and does not touch the game's RNG.

### Presentation

The CPU computes its whole turn instantly. `Game.runCpuPhase()` replays the actions one at a time with a short delay (260 ms) and the same animations as the player's. If the scene has no controller, the CPU simply ends its phase. If a plan ever lacks `endTurn`, the scene adds it, and an illegal CPU action is logged and skipped.

---

## 10. UI

### Pages (Next.js)

- `/`: main menu (Start skirmish, How to play). Start skirmish warms the game code on hover, focus or touch.
- `/how-to-play`: the rules as a slideshow (see below).
- `/play`: loading screen, then the game.

### How to Play slideshow

Nine slides: goal, squad, action points, terrain, hit chance, overwatch, line of sight, controls and tips (with a Start skirmish button on the last one). All numbers are read from `Balance.ts` and the terrain table, so the page never disagrees with the game.

- Slides glide left to right. The text panel moves slightly faster than its frame and fades, which is a second parallax layer on top of the Pixi one.
- Behind them, `ParallaxBackdrop` scrolls four layers (grid, walls, cover, units) at different speeds. Blue squads sit on the left and red on the right, so reading the rules walks you across the battlefield.
- Controls: Previous and Next buttons, clickable dots, left and right arrow keys, Home and End, and swipe on touch.
- Accessibility: the slideshow is a labelled carousel, off-screen slides are `inert`, a live region announces the current slide, and reduced motion removes the transitions.

### Loading screen

`preloadGame()` runs weighted steps (fonts, graphics, the game screen code, building the initial state) and reports progress. The loading screen shows the real skirmish map filling in from the left, with a progress bar and the current step. It stays up for at least 0.7 seconds so a fast load does not flash, and a failed load shows a retry button.

### Console layout

The match screen is laid out like a handheld console (`GameCanvas.tsx`):

```
Portrait phone                      Wide screen or landscape tablet
+------------------+                +---------------------+-----------+
|   TOP SCREEN     |                |                     | info      |
|   (Pixi board)   |                |    TOP SCREEN       | screen    |
+------------------+                |    (Pixi board)     +-----------+
|   BOTTOM SCREEN  |                |                     | controls  |
|   (info, squad)  |                |                     | (key caps |
+------------------+                |                     |  shown)   |
|  VIEW  END TURN  |                +---------------------+-----------+
|  D-pad    WATCH  |
|     NEXT BACK ACT|
+------------------+
```

- The board keeps a 4:3 screen at the top (capped at 48% of the screen height), so it matches the 16 x 12 map. The bottom half scrolls if a short phone cannot fit it all.
- At landscape widths of 640 px and up the layout switches to the side panel on the right.
- The canvas is the board's own screen, so nothing is drawn over it. Pixi fits the board into it with a small margin (`INSETS` in `Game.ts`).
- The bottom half appears once the scene has sent its first snapshot.

### Bottom screen (info)

`GameHud.tsx`. A header with the Menu link, the turn and phase, the unit counts (You / CPU), the Settings button and zoom buttons. Below it, the status line (the preview of the highlighted action when there is one, otherwise the instruction or error) with an info line for the tile or unit under the cursor, then four squad buttons with role, HP, AP and an overwatch marker. A downed unit shows as Down. Also here: the Victory / Defeat dialog with Play again and Back to menu.

Every piece reads only the store value it shows, so moving the cursor re-renders the status lines but not the squad buttons, and a unit taking damage does not re-render the header.

### Settings

`SettingsDialog.tsx` is a Settings button (sliders icon) in the info panel header and the dialog it opens. It uses the browser's own `<dialog>` with `showModal()`, which gives a focus trap, Esc to close, an inert page behind it and focus returned to the button, with no code of ours. `KeyboardInput` ignores keys pressed inside a dialog, so Esc closes it instead of cancelling a unit.

| Setting | Default | Effect |
|---|---|---|
| Fog of war | On | `GameSettings.fog` in `store/settings.ts`. A role="switch" button in the dialog |

How a change travels:

```
switch → store.setFog(on) → saves to localStorage (settings.ts)
                          → bridge.setFog(on) → Game.setFog(on) → vision and highlights redraw at once
```

- The settings live in the game store, which starts from `loadSettings()` and saves with `saveSettings()` (wired in `GameStoreProvider`). A new match, or a reload, starts from what was saved.
- Reading is forgiving: a missing, corrupted or hand-edited value falls back to the default for that setting. Saving is best effort, so a browser that blocks storage still gets the setting for the current visit.
- A scene that attaches to the store is given the current setting straight away.
- To add a setting: add it to `GameSettings` and `DEFAULT_SETTINGS`, read it in `parseSettings`, give it a command in `gameStore.ts`, and add a row to the dialog.

### Control deck

`GameController.tsx`. A D-pad on the left and four round action buttons on the right, laid out like the keys that press them: `I` on top and `J` `K` `L` in a row under it, an upside-down T, the same shape as `W` `A` `S` `D`.

```
VIEW                    END TURN

  D-pad                  WATCH (I)
  (W A S D)     NEXT (J)  BACK (K)  ACT (L)
```

Each action button is named for what it does (WATCH, NEXT, BACK, ACT), not a letter, so nobody has to learn a code. END TURN and VIEW are slim buttons at the top of the deck, out of the way of the thumbs and away from the buttons used every move, which also makes ending a turn by accident harder. There is no row of buttons at the bottom.

- **Fires on press**, not release, so taps feel instant. The D-pad repeats while held (after 320 ms, then every 110 ms). The action buttons never repeat, so End Turn cannot be fired twice by accident.
- **Keyboard and screen readers** activate a button through a click with no pointer; that path fires once and never double fires with a touch.
- A mouse press does not take keyboard focus, so Space and Enter keep acting as the ACT key.
- **On a computer** (precise pointer) each button shows its key and lights up while that key is held. On a phone the key caps are hidden by CSS.
- Buttons are disabled when the player cannot act. VIEW (reset view) always works. WATCH is disabled when the selected unit cannot watch.

### Board (Pixi)

- Tile grid with distinct visuals for open, cover and wall
- Fog of war: a translucent dark layer between the terrain and the units covers every tile your squad cannot see. Enemies standing in it are not drawn. The hover info says "(out of sight)"
- Units as circles (riflemen) and diamonds (snipers) in side colours, with an HP bar, AP pips on your own units, and a ring when on overwatch
- Highlights: reachable tiles (blue), shootable targets (red), the selected unit, the planned move path with its AP cost, and the hover, touch or cursor outline
- A hit-chance label above a targeted enemy, with the breakdown (accuracy, range, cover) in the status line
- Event animations: units walk tile by tile, shot tracer and muzzle flash, floating `-3` or `MISS`, a hit pulse, death fade, and a phase banner ("Turn 2 · Enemy phase"). With reduced motion these jump to their end
- Camera: fits the whole board into its screen, pans, zooms around the pointer or fingers, and cannot be dragged far off screen. It refits on resize until the player moves it. When zoomed in, it follows the cursor so the cursor never leaves the screen

MVP visuals use simple shapes (`Graphics`) in place of sprite art.

### Controls

All devices produce the same `InputIntent` values, so game code never cares which device is used. The console buttons, the keys and the gestures all travel the same path. The keyboard map is one table, `PAD_BINDINGS` in `KeyBindings.ts`; the keyboard, the on-screen deck and its key-press highlight all read it.

| Button | Key | Intent | Does |
|---|---|---|---|
| D-pad | `W` `A` `S` `D`, arrow keys | `moveCursor` | Moves the tile cursor. The first press only shows it, on the selected unit or your first unit |
| ACT (`L`) | `L`, `Enter`, `NumpadEnter`, `Space` | `confirm` | Acts at the cursor: select a unit, move, or shoot. It acts at once, with no preview step |
| BACK (`K`) | `K`, `Esc` | `cancel` | Clears a pending preview, then the inspect text, then the selection |
| WATCH (`I`) | `I`, `O` | `overwatch` | Overwatch for the selected unit |
| NEXT (`J`) | `J`, `E` | `cycleUnit` | Next unit that can still act (`Q` is previous) |
| END TURN | `T` | `endTurn` | End your turn |
| VIEW | `R`, `0` | `resetCamera` | Reset the camera |

| Action | Keyboard | Mouse | Touch |
|---|---|---|---|
| Select a unit | `1`-`4`, `Q` / `E` | Click the unit or its squad button | Tap the unit or its squad button |
| Move or shoot | Cursor, then A | Click the tile or enemy | Tap to preview, tap again to confirm |
| Cancel | `K`, `Esc` | Right-click | Two-finger tap |
| Pan camera | (follows the cursor) | Drag | One- or two-finger drag |
| Zoom | `+` / `-` | Wheel or trackpad pinch | Pinch |
| Inspect unit or tile | Move the cursor onto it | Hover | Long-press |

Design rules:

- **Everything is reachable on every device.**
- **Touch previews before it commits** for taps on the board. With the D-pad the cursor is the preview: the status line shows the path or the hit chance, and A confirms.
- **Keys use physical positions** (`event.code`), so WASD works on AZERTY and other layouts.
- **Browser and OS shortcuts are never hijacked** (Ctrl, Cmd and Alt combinations are ignored), keys are ignored while typing in a form field, and `Tab` stays free.
- **Held keys repeat only for the cursor and zoom.** One-shot commands, especially End Turn, never repeat.
- **Input locks during the CPU turn.** Panning, zooming, hovering, inspecting and camera reset still work.
- **Touch gestures are tuned in one place** (`GESTURE` in `GestureRecognizer.ts`).
- **The canvas disables the browser's own touch handling** (`touch-action: none`), and so do the on-screen buttons.

---

## 11. Build order

- [x] `types.ts`, `Balance.ts`, `Grid.ts`, `Rng.ts`, `GameState.ts`, first map
- [x] Input layer (keyboard, mouse, touch)
- [x] `Visibility.ts`
- [x] `Combat.ts`
- [x] `Pathfinding.ts` (cheapest-first Dijkstra search, simpler than A* for small AP budgets)
- [x] `TurnManager.ts`: `applyAction`, phases, AP reset, win check
- [x] `/` menu and `/play` route
- [x] `/how-to-play` slideshow with the Pixi parallax backdrop
- [x] Loading screen and preloader (`PlayClient.tsx`, `LoadingScreen.tsx`, `preload.ts`)
- [x] `GameCanvas.tsx` and `Game.ts`: grid, units, highlights, camera, input handling, animations
- [x] Info screen and game-over dialog (React, reading the game store)
- [x] `gameStore.ts` (Zustand): per-match store, commands, selectors, structural sharing
- [x] Console layout and control deck (D-pad, WATCH / NEXT / BACK / ACT in an upside-down T, END TURN, VIEW) and the W A S D / I J K L key map
- [x] Fog of war: `visibleTilesOf` / `unitsHiddenFrom` in the engine, a dimmed fog layer and hidden enemies in `Game.ts`
- [x] `CpuController.ts`: simple version first, then the scoring AI

---

## 12. Testing

Vitest unit tests run without a browser: 11 test files, 204 tests (`npm run test:run`). The CPU tests play full matches, so they have an explicit 60 second timeout.

**Written:**

- `GameState` and RNG, `Grid`, `Visibility` (line of sight, sight range, and the fog-of-war functions `visibleTilesOf` and `unitsHiddenFrom`), `Combat`, `Pathfinding`
- `TurnManager`: turn ownership, move, overwatch firing mid-path, AP reset and phase switching, win detection
- `GestureRecognizer` and `KeyBindings` (the console key map: every button, no key bound twice, the on-screen label really presses its button)
- `gameStore`: commands reach the attached scene, detach and remount, structural sharing of the squad, selector defaults, and the settings (change, save, tell the scene, keep across matches)
- `settings`: parsing, defaults, round trip, and storage that is missing, corrupted or refuses to save
- Both CPU controllers: never return an illegal action, always end their turn, do not modify the state they are given, plan the same turn for the same position, finish most matches against themselves, and the scoring CPU beats the simple one

**Not unit-tested (browser-only, checked by playing):** `Game.ts`, the React screens and control deck, `PlayClient`, the preloader and the parallax backdrop. A manual pass should cover:

- A full match from menu to Victory or Defeat, then Play again
- Touch: tap to preview, tap again to confirm, pinch, two-finger cancel, long-press inspect
- Keyboard only, including Tab order around the HUD
- Reduced motion on and off
- React Strict Mode in dev: no duplicate canvases and no console errors on mount and unmount
- Resize and rotate, and a phone-sized portrait screen: the bottom half should scroll rather than push the controls off screen
- Control deck: tap and hold the D-pad (repeat), press the four action buttons, and on a computer check each key lights up its button
- Fog of war: the dimmed tiles follow your units, an enemy behind a wall is not drawn, and it appears when you walk into sight of it
- Settings: switch fog of war off in the middle of a match (hidden enemies appear, the dim layer goes), switch it back on, reload the page and check the choice was remembered, and check Esc closes the dialog without deselecting a unit

**To add:** a `Game.ts` smoke test in a browser environment if it ever becomes worth the setup.

---

## 13. Definition of done (MVP)

- [x] A full match can be played from menu to win/lose screen
- [x] All actions and rules in section 6 work as specified
- [x] The CPU takes complete, legal turns and plays recognisably sensibly
- [x] Engine tests pass (`npm run test:run`)
- [ ] No console errors in React Strict Mode (Pixi mounts and destroys cleanly): code is written for it, still to confirm in a browser
- [x] `npm run build` succeeds

### Known gaps and next steps

- Fog of war can be switched at any time, including mid-match. That suits a single-player game, but a ranked or competitive mode would need to lock it for the whole match.
- Fog of war is a view layer only. A move does not stop when an enemy comes into view part-way along the path (it plays out in full), and the `CPU 4` unit count still shows how many enemies are left.
- The CPU ignores the fog when deciding where to walk. Giving it the same limited view (and a search behaviour for when it has lost you) would be the fair next step.
- Phones held in landscape use the side-panel layout, which scrolls. A dedicated layout (D-pad left of the screen, buttons right) would suit them better.
- The first D-pad press only shows the cursor, by design. If players expect it to move at once, change `cursorStart()` handling in `Game.ts`.
- `ParallaxBackdrop.tsx` contains no JSX and could be renamed to `.ts`.
- No sprite art or audio yet. Add URLs to `GAME_ASSETS` in `renderer/preload.ts` when they exist.
- Balance numbers (`UNIT_STATS`, `HIT_CHANCE`, `CPU_AI`) are starting points for playtesting.
- Post-MVP ideas are listed in the README roadmap.