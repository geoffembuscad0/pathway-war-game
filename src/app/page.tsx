import Link from "next/link";
import { ACTION_COST, HIT_CHANCE, UNIT_STATS } from "@/engine/Balance";
import { parseMap, posKey, TERRAIN } from "@/engine/Grid";
import { skirmish01 } from "@/engine/maps/skirmish01";

// Server Component: rendered ahead of time, so no game code reaches the browser.
const map = parseMap(skirmish01);

const units = new Map(
  [
    ...map.playerSpawns.map((s) => ({ ...s, color: "bg-ally" })),
    ...map.cpuSpawns.map((s) => ({ ...s, color: "bg-enemy" })),
  ].map((s) => [posKey(s.pos), s]),
);

const TILE_CLASS = { open: "bg-ground", cover: "bg-brush", wall: "bg-stone" };

const ACTIONS = [
  ["Move", `${TERRAIN.open.moveCost} AP per open tile, ${TERRAIN.cover.moveCost} per cover tile.`],
  ["Shoot", `${ACTION_COST.shoot} AP. You need a clear line of sight.`],
  ["Overwatch", "${ACTION_COST.overwatch} AP and ends the unit\'s turn. It fires once at an enemy that moves where it can see."],
  ["End turn", "Free. The CPU takes its turn."],
];

const CONTROLS = [
  ["Select a unit", "1 to 4, Q, E or click", "Tap"],
  ["Move or shoot", "Click, or arrows and Enter", "Tap to preview, tap again"],
  ["Cancel", "Esc or right-click", "Two-finger tap"],
  ["Pan and zoom", "Drag, W A S D, wheel", "Drag and pinch"],
  ["Overwatch", "O or HUD button", "HUD button"],
  ["End turn", "T or HUD button", "HUD button"],
  ["Reset camera", "0 or HUD button", "HUD button"],
];

function Board() {
  return (
    <div
      role="img"
      aria-label="The skirmish map: your four units on the left face four CPU units on the right, with cover and walls between."
      className="grid gap-px border-4 border-paper/20 bg-field"
      style={{ gridTemplateColumns: `repeat(${map.width}, 1fr)` }}
    >
      {map.tiles.flatMap((row, y) =>
        row.map((tile, x) => {
          const unit = units.get(posKey({ x, y }));
          return (
            <div key={posKey({ x, y })} className={`aspect-square p-[18%] ${TILE_CLASS[tile]}`}>
              {unit && (
                <div
                  className={`h-full w-full ${unit.color} ${unit.role === "sniper" ? "rotate-45" : "rounded-full"}`}
                />
              )}
            </div>
          );
        }),
      )}
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <section className="grid min-h-[80svh] items-center gap-10 lg:grid-cols-[2fr_3fr]">
        <div>
          <h1 className="font-display text-6xl font-extrabold leading-[0.9] sm:text-8xl">
            Pathway War Game
          </h1>
          <p className="mt-5 max-w-md text-lg">
            Lead a squad of four across the field. Use cover, set ambushes and wipe out the enemy
            before they wipe out you.
          </p>
          <nav aria-label="Main menu" className="mt-8 flex flex-wrap gap-4">
            <Link href="/play" className="bg-paper px-7 py-3 font-display text-2xl font-semibold text-field hover:bg-white">
              Start skirmish
            </Link>
            <a href="#how-to-play" className="border-2 border-paper/50 px-7 py-3 font-display text-2xl font-semibold hover:border-paper">
              How to play
            </a>
          </nav>
        </div>
        <figure>
          <Board />
          <figcaption className="mt-3 text-sm text-paper/75">
            Blue is your squad, red is the CPU. Diamonds are snipers, green is cover and grey is wall.
          </figcaption>
        </figure>
      </section>

      <section id="how-to-play" className="scroll-mt-8 space-y-10 py-16">
        <div>
          <h2 className="font-display text-4xl font-extrabold">How to play</h2>
          <p className="mt-3 max-w-2xl">
            You and the CPU take turns. Each unit has {UNIT_STATS.rifleman.maxAp} action points (AP)
            per turn. A target in cover is {TERRAIN.cover.coverPenalty}% harder to hit, and every shot
            lands between {HIT_CHANCE.min}% and {HIT_CHANCE.max}% of the time.
          </p>
        </div>

        <dl className="grid gap-6 sm:grid-cols-2">
          {ACTIONS.map(([name, text]) => (
            <div key={name}>
              <dt className="font-display text-2xl font-semibold">{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>

        <div className="overflow-x-auto">
          <table className="w-full min-w-md text-left">
            <caption className="mb-2 text-left font-display text-2xl font-semibold">Your squad</caption>
            <thead>
              <tr>
                {["Unit", "HP", "Accuracy", "Damage", "Best range"].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(UNIT_STATS).map(([role, s]) => (
                <tr key={role} className="border-t border-paper/20">
                  <th scope="row" className="py-2 pr-4 capitalize">{role}</th>
                  <td>{s.maxHp}</td>
                  <td>{s.accuracy}%</td>
                  <td>{s.damage}</td>
                  <td>{s.bestRange} tiles</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-md text-left">
            <caption className="mb-2 text-left font-display text-2xl font-semibold">Controls</caption>
            <thead>
              <tr>
                {["Action", "Keyboard and mouse", "Touch"].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CONTROLS.map(([action, desktop, touch]) => (
                <tr key={action} className="border-t border-paper/20">
                  <th scope="row" className="py-2 pr-4">{action}</th>
                  <td className="pr-4">{desktop}</td>
                  <td>{touch}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="border-t border-paper/20 py-6 text-sm text-paper/75">
        An original game inspired by the turn-based tactics genre. Not affiliated with Pathway to
        Glory or its publishers.
      </footer>
    </main>
  );
}