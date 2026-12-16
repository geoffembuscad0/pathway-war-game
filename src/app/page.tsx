import Link from "next/link";
import StartLink from "@/components/StartLink";
import { parseMap, posKey } from "@/engine/Grid";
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
            <StartLink href="/play" className="bg-paper px-7 py-3 font-display text-2xl font-semibold text-field hover:bg-white">
              Start skirmish
            </StartLink>
            <Link href="/how-to-play" className="border-2 border-paper/50 px-7 py-3 font-display text-2xl font-semibold hover:border-paper">
              How to play
            </Link>
          </nav>
        </div>
        <figure>
          <Board />
          <figcaption className="mt-3 text-sm text-paper/75">
            Blue is your squad, red is the CPU. Diamonds are snipers, green is cover and grey is wall.
          </figcaption>
        </figure>
      </section>

      <footer className="border-t border-paper/20 py-6 text-sm text-paper/75">
        An original game inspired by the turn-based tactics genre. Not affiliated with Pathway to
        Glory or its publishers.
      </footer>
    </main>
  );
}