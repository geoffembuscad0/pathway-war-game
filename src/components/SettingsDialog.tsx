'use client';

import { useId, useRef } from 'react';
import { useGameStore } from '@/store/GameStoreProvider';
import { selectFog } from '@/store/gameStore';

/**
 * The Settings button and its dialog.
 *
 * It uses the browser's own <dialog>, opened with showModal(), which gives us
 * for free what a hand-made dialog has to rebuild: focus moves inside and stays
 * there, Esc closes it, the page behind it is inert, and focus returns to the
 * button afterwards. KeyboardInput ignores keys pressed inside a dialog, so Esc
 * closes this instead of cancelling a unit.
 *
 * Changes apply at once and are remembered (see store/settings.ts), so there is
 * no Save button, only Done.
 */
export default function SettingsMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fogLabelId = useId();
  const fogHelpId = useId();
  const fog = useGameStore(selectFog);
  const setFog = useGameStore((s) => s.setFog);

  return (
    <>
      <button
        type="button"
        aria-label="Settings"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="border-2 border-paper/50 bg-field/85 px-2.5 py-1.5 enabled:hover:border-paper"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-5 w-5 fill-none stroke-current"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // A click on the dark backdrop lands on the dialog element itself, so close then.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] border border-paper/20 bg-field p-0 text-paper backdrop:bg-black/70"
      >
        <div className="p-6">
          <h2 id={titleId} className="font-display text-4xl font-extrabold leading-none">
            Settings
          </h2>

          <div className="mt-6 flex items-start justify-between gap-4">
            <div>
              <p id={fogLabelId} className="font-display text-xl font-semibold">
                Fog of war
              </p>
              <p id={fogHelpId} className="mt-1 text-sm text-paper/80">
                Dims the tiles your squad cannot see and hides the enemies standing on them. Turn it off to see the whole
                battlefield.
              </p>
            </div>

            <div className="flex flex-none items-center gap-2">
              <span aria-hidden="true" className="w-8 text-right font-display text-lg font-semibold">
                {fog ? 'On' : 'Off'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={fog}
                aria-labelledby={fogLabelId}
                aria-describedby={fogHelpId}
                onClick={() => setFog(!fog)}
                className={`relative h-7 w-12 flex-none border-2 transition-colors motion-reduce:transition-none ${
                  fog ? 'border-ally bg-ally/40' : 'border-paper/50 bg-ground'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0.5 h-5 w-5 bg-paper transition-[left] motion-reduce:transition-none ${
                    fog ? 'left-6' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="mt-8 flex justify-end">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="bg-paper px-7 py-2 font-display text-2xl font-semibold text-field hover:bg-white"
            >
              Done
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}