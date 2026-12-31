# Pathway War Game

A single-player, turn-based tactics game built with **Next.js** and **PixiJS**. Command a small squad across a grid battlefield and outmaneuver a CPU-controlled enemy.

> Working title. This is an original game inspired by the turn-based tactics genre, including N-Gage's *Pathway to Glory*. It is not affiliated with that game or its publishers and uses none of its assets, names, or code.

**Status:** Playable MVP. A full skirmish runs from the menu to the Victory or Defeat screen. See the roadmap at the bottom for what is next.

---

## How to play

You and the CPU take turns. On your turn, you can give each of your units orders until it runs out of **action points (AP)**. When you are done, end your turn and the CPU takes its turn.

**Win** by eliminating every enemy unit. **Lose** if all of your units are eliminated.

Prefer slides? The in-game **How to play** page (`/how-to-play`) covers everything below as a slideshow.

### Your squad

| Unit | HP | Accuracy | Damage | Sight range | Best range |
|---|---|---|---|---|---|
| Rifleman | 10 | 70% | 3 | 8 tiles | 5 tiles |
| Sniper | 8 | 85% | 6 | 12 tiles | 10 tiles |

Each side begins with 3 Riflemen and 1 Sniper. Every unit has **4 AP** per turn.

### Actions

| Action | AP cost | What it does |
|---|---|---|
| **Move** | 1 per open tile, 2 per cover tile | Move along a path (up, down, left, right). |
| **Shoot** | 2 | Fire at an enemy you can see. You can shoot twice per turn with 4 AP. |
| **Overwatch** | 2 | Ends the unit's turn. It will take one reaction shot at the first enemy that moves into its sight. |
| **End turn** | 0 | Hand control to the CPU. |

### Terrain

| Tile | Movement | Line of sight | Notes |
|---|---|---|---|
| Open | Cost 1 | Clear | No bonus |
| Cover (forest, rubble, sandbags) | Cost 2 | Clear | Units standing here are **25% harder to hit** |
| Wall | Blocked | Blocked | Hide behind it, but you cannot walk or shoot through it |

### Shooting and hit chance

Your chance to hit depends on the shooter's accuracy, the distance, and the target's position:

```
hit chance = accuracy
           − 5% for every tile beyond the shooter's best range
           − 25% if the target is on a cover tile
           − 10% if it is an overwatch reaction shot
```

The result is always kept between **5% and 95%**, so no shot is ever guaranteed or impossible. Hover over an enemy to see the exact chance before you commit.

A hit deals the shooter's full damage. A unit at 0 HP is removed from the battle.

### Overwatch

Overwatch turns a unit into a trap. Set it when you do not want to advance but want to punish the enemy for doing so.

- It costs 2 AP and ends that unit's turn.
- If an enemy moves into its line of sight and sight range, the unit fires once at that enemy with a −10% penalty.
- Reaction shots happen mid-move, so an enemy can be stopped partway along its path.
- After firing, the overwatch is used up. Overwatch also expires at the start of your next turn.

### Line of sight

You can only shoot what you can see. A straight line between two tiles must not cross a wall, and the target must be within the shooter's sight range. Units do not block sight.

Walls hide both sides equally, but a Sniper sees further (12 tiles) than a Rifleman (8), so a Sniper can spot a Rifleman that cannot see it back.

### Fog of war

Tiles that none of your units can see are dimmed, and enemies standing on them are hidden. The terrain stays readable, so you can still plan a route; only what is out there is unknown. Your units reveal what they can see, so the fog lifts as you advance and closes behind you.

- Hover over a dimmed tile and the info line says it is out of sight.
- A hidden enemy never shows up in highlights, hover text or previews. If you walk into one, the move stops with "Something is in the way".
- Enemies that move or fight in the fog are not shown, and their moves are skipped quickly.
- The enemy count at the top (`CPU 4`) still shows how many are left.
- You can turn fog of war off, and back on, at any time in **Settings** (see below).

### Tips

- Move into cover before you end your turn.
- Keep your Sniper back where it has clear lanes and use Riflemen to take the front.
- Use overwatch on chokepoints and let the CPU walk into it.
- Focus fire. Two good shots on one enemy are better than single shots on two.

---

## Controls

The game is laid out like a handheld console. On a phone in portrait mode the board is the top screen, an info panel with your squad is the bottom screen, and a control deck sits underneath. On a computer you use the keyboard, and the same deck shows which key is which and lights up as you press it.

The four action buttons are arranged like the keys that press them: `I` on top and `J` `K` `L` in a row under it, the same upside-down T as `W` `A` `S` `D`.

```
VIEW                    END TURN

  D-pad                  WATCH (I)
  (W A S D)     NEXT (J)  BACK (K)  ACT (L)
```

| Button | Key | What it does |
|---|---|---|
| **D-pad** | `W` `A` `S` `D` or the arrow keys | Move the tile cursor (hold to repeat). The first press shows the cursor on your unit |
| **ACT** | `L`, `Enter` or `Space` | Act at the cursor: select your unit, move there, or shoot the enemy there |
| **BACK** | `K` or `Esc` | Cancel or deselect |
| **WATCH** | `I` or `O` | Overwatch |
| **NEXT** | `J` or `E` | Next unit that can still act (`Q` goes to the previous one) |
| **END TURN** | `T` | End your turn |
| **VIEW** | `R` or `0` | Reset the camera |

More controls:

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Select a unit directly | `1`-`4`, or click its squad button | Tap its squad button |
| Move or shoot | Click the tile or enemy | Tap to preview, tap again to confirm |
| Cancel | Right-click | Two-finger tap |
| Pan the camera | Drag (the camera also follows the cursor) | Drag with one or two fingers |
| Zoom | `+` / `-`, mouse wheel, or the `-` / `+` buttons | Pinch, or the `-` / `+` buttons |
| Inspect a unit or tile | Hover, or move the cursor onto it | Long-press |

A typical turn with the pad: press **NEXT** to select a unit (or move the cursor onto one and press **ACT**), move the cursor to a blue tile or a red enemy to see the path or the hit chance, then press **ACT** again to move or shoot. Press **END TURN** when you are done.

Orders are ignored while the CPU is playing, but you can still pan, zoom and inspect. The keys are all listed in one table, `PAD_BINDINGS` in `src/renderer/input/KeyBindings.ts`, so changing a key changes the game and the on-screen legend together.

---

## Settings

Open **Settings** (the sliders button at the top of the info panel) to change how the game plays:

| Setting | Default | What it does |
|---|---|---|
| **Fog of war** | On | Dims the tiles your squad cannot see and hides the enemies standing on them. Off shows the whole battlefield |

Changes apply straight away, even in the middle of a match, and are remembered in your browser (`localStorage`), so they carry over to your next match. Esc or **Done** closes the dialog.

---

## The CPU opponent

The CPU plays by the same rules as you. On its turn, it:

1. Looks at every action each unit could take.
2. Scores them: kills, expected damage, danger from your line of sight, and available cover.
3. Picks one of the best options (with a bit of randomness) and repeats until it is done.

It only shoots at units it can actually see, and it will use overwatch when it has nothing safe to do. Fog of war is for you only: the CPU always knows where your squad is when it decides where to walk. It also avoids walking into your overwatch, goes around walls instead of hugging them, and gets bolder as the match drags on. A simpler "walk toward and shoot" CPU (`SimpleCpuController`) is kept for testing.

---

## Getting started

### Requirements

- Node.js (current LTS)
- npm

### Install and run

```bash
git clone <your-repo-url>
cd pathway-war-game
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and press **Start skirmish** (or go straight to `/play`). The rules slideshow is at `/how-to-play`.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Run the production build |
| `npm run lint` | Lint the project |
| `npm test` | Run the unit tests in watch mode (Vitest) |
| `npm run test:run` | Run the unit tests once |

---

## Tech stack

- [Next.js](https://nextjs.org): app framework, routing, project structure
- [PixiJS](https://pixijs.com) v8: board, units and animations, plus the parallax backdrop on the How to Play page
- TypeScript: the game engine is plain TS with no UI dependencies
- [Zustand](https://zustand-demo.pmnd.rs): one store per match screen, the bridge between the Pixi scene and the React screens and control deck
- [Vitest](https://vitest.dev): engine, input and CPU tests

See [`documentation.md`](./documentation.md) for the full MVP specification, architecture, and build plan.

---

## Roadmap

**MVP**
- [x] Design and specification
- [x] Game engine (state, rules, pathfinding)
- [x] Pixi board renderer and HUD
- [x] CPU opponent (simple, then scoring)
- [x] Playable skirmish from menu to victory screen
- [x] How to Play slideshow with a parallax backdrop
- [x] Loading screen and preloader
- [x] Zustand game store
- [x] Console-style layout and controls (D-pad, WATCH / NEXT / BACK / ACT in an upside-down T, END TURN and VIEW, key map)
- [x] Fog of war (a dimmed layer over unseen tiles, hidden enemies)
- [x] Settings dialog (fog of war on / off, remembered between visits)

**Next**
- Sprite art and audio
- Balance tuning from playtests
- A dedicated landscape-phone layout (D-pad left of the screen, buttons right)

**Later**
- Undo and save/load
- Campaign with persistent squads and promotions
- More unit types (medic, machine gunner, engineer) and grenades
- Prone stance and suppression
- Difficulty levels, more maps, audio

---

## License

To be decided.