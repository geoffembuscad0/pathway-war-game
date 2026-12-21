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

### Tips

- Move into cover before you end your turn.
- Keep your Sniper back where it has clear lanes and use Riflemen to take the front.
- Use overwatch on chokepoints and let the CPU walk into it.
- Focus fire. Two good shots on one enemy are better than single shots on two.

---

## Controls

Play with a keyboard and mouse on a computer, or with touch on a phone or tablet.

| Action | Keyboard | Mouse | Touch |
|---|---|---|---|
| Select a unit | `1`-`4`, or `Q` / `E` for previous / next | Click the unit | Tap the unit |
| Move or shoot | Arrow keys to aim, `Enter` or `Space` to confirm | Click the tile or enemy | Tap to preview, tap again to confirm |
| Cancel / deselect | `Esc` | Right-click | Two-finger tap |
| Overwatch | `O` | Overwatch button | Overwatch button |
| End turn | `T` | End Turn button | End Turn button |
| Pan the camera | `W` `A` `S` `D` | Drag | Drag with one or two fingers |
| Zoom | `+` / `-` | Mouse wheel, or the HUD buttons | Pinch, or the HUD buttons |
| Reset the camera | `0` | Reset button | Reset button |
| Inspect a unit or tile | Move the cursor over it | Hover | Long-press |

On touch screens the first tap previews a move or shot (path or hit chance) and the second tap on the same spot confirms it.

The squad buttons along the bottom show each unit's HP and AP, and select it with a click or tap (the same as keys `1`-`4`). Orders are ignored while the CPU is playing, but you can still pan, zoom and inspect.

---

## The CPU opponent

The CPU plays by the same rules as you. On its turn, it:

1. Looks at every action each unit could take.
2. Scores them: kills, expected damage, danger from your line of sight, and available cover.
3. Picks one of the best options (with a bit of randomness) and repeats until it is done.

It only shoots at units it can actually see, and it will use overwatch when it has nothing safe to do. It also avoids walking into your overwatch, goes around walls instead of hugging them, and gets bolder as the match drags on. A simpler "walk toward and shoot" CPU (`SimpleCpuController`) is kept for testing.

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
- [Zustand](https://zustand-demo.pmnd.rs): installed for the UI and game state bridge; the store is not built yet, so the HUD reads snapshots from the game scene for now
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

**Next**
- Zustand store for the HUD
- Sprite art and audio
- Balance tuning from playtests

**Later**
- Fog of war
- Undo and save/load
- Campaign with persistent squads and promotions
- More unit types (medic, machine gunner, engineer) and grenades
- Prone stance and suppression
- Difficulty levels, more maps, audio

---

## License

To be decided.