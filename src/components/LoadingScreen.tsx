import { parseMap, posKey } from '@/engine/Grid';
import { skirmish01 } from '@/engine/maps/skirmish01';

const map = parseMap(skirmish01);

const SPAWNS = new Map(
  [
    ...map.playerSpawns.map((s) => ({ ...s, color: 'bg-ally' })),
    ...map.cpuSpawns.map((s) => ({ ...s, color: 'bg-enemy' })),
  ].map((s) => [posKey(s.pos), s])
);

const TILE_CLASS = { open: 'bg-ground', cover: 'bg-brush', wall: 'bg-stone' };

interface Props {
  /** 0 to 1. */
  progress: number;
  label: string;
}

/**
 * Shown while /play prepares the game. The skirmish map fills in from the left
 * as loading advances, so the wait is the squads deploying onto the field.
 */
export default function LoadingScreen({ progress, label }: Props) {
  const percent = Math.round(progress * 100);

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-6 px-5 py-10 sm:px-8">
      <h1 className="font-display text-5xl font-extrabold leading-none sm:text-7xl">Deploying</h1>

      <div
        aria-hidden="true"
        className="grid gap-px border-4 border-paper/20 bg-field"
        style={{ gridTemplateColumns: `repeat(${map.width}, 1fr)` }}
      >
        {map.tiles.flatMap((row, y) =>
          row.map((tile, x) => {
            const revealed = (x + 1) / map.width <= progress + 0.0001;
            const unit = SPAWNS.get(posKey({ x, y }));
            return (
              <div
                key={posKey({ x, y })}
                className={`aspect-square p-[18%] transition-colors duration-300 motion-reduce:transition-none ${
                  revealed ? TILE_CLASS[tile] : 'bg-ground/30'
                }`}
              >
                {unit && revealed && (
                  <div
                    className={`h-full w-full ${unit.color} ${unit.role === 'sniper' ? 'rotate-45' : 'rounded-full'}`}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      <div>
        <div
          role="progressbar"
          aria-label="Loading the game"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-3 w-full bg-paper/15"
        >
          <div
            className="h-full bg-paper transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="mt-3 flex justify-between font-display text-xl font-semibold" aria-live="polite">
          <span>{label}</span>
          <span aria-hidden="true">{percent}%</span>
        </p>
      </div>

      <p className="text-paper/75">Tip: move into cover before you end your turn.</p>
    </main>
  );
}