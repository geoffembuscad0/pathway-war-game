'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Slide } from '@/content/rules';

// Pixi is browser-only: keep it out of the server render and the first bundle.
const ParallaxCanvas = dynamic(() => import('./ParallaxCanvas'), { ssr: false });

/** A horizontal drag longer than this (CSS px) turns the page. */
const SWIPE_MIN_PX = 50;

export default function HowToPlayClient({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const last = slides.length - 1;
  const swipeStart = useRef<number | null>(null);

  const step = useCallback(
    (direction: 1 | -1) => setIndex((i) => Math.min(last, Math.max(0, i + direction))),
    [last]
  );

  // Keyboard: arrows turn the page, Home and End jump to the ends.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'ArrowRight') step(1);
      else if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'Home') setIndex(0);
      else if (event.key === 'End') setIndex(last);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, last]);

  // Touch and mouse swipe on the slides.
  const onPointerDown = (event: ReactPointerEvent): void => {
    swipeStart.current = event.clientX;
  };
  const onPointerUp = (event: ReactPointerEvent): void => {
    if (swipeStart.current === null) return;
    const dx = event.clientX - swipeStart.current;
    swipeStart.current = null;
    if (Math.abs(dx) >= SWIPE_MIN_PX) step(dx < 0 ? 1 : -1);
  };

  return (
    <div className="relative min-h-svh overflow-hidden">
      <ParallaxCanvas progress={index} slideCount={slides.length} />

      <div className="relative z-10 flex min-h-svh flex-col">
        <header className="flex items-center justify-between px-5 py-4 sm:px-10">
          <Link href="/" className="font-display text-xl font-semibold hover:underline">
            Back to menu
          </Link>
          <p className="font-display text-xl font-semibold" aria-hidden="true">
            {index + 1} / {slides.length}
          </p>
        </header>

        <main className="flex-1 overflow-hidden">
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="How to play"
            className="h-full touch-pan-y"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipeStart.current = null)}
          >
            <div
              className="flex h-full transition-transform duration-700 ease-[cubic-bezier(.65,0,.35,1)] motion-reduce:transition-none"
              style={{ transform: `translateX(-${index * 100}%)` }}
            >
              {slides.map((slide, i) => (
                <SlideView
                  key={slide.id}
                  slide={slide}
                  label={`Slide ${i + 1} of ${slides.length}: ${slide.title}`}
                  offset={i - index}
                />
              ))}
            </div>
          </div>
        </main>

        <footer className="flex items-center justify-between gap-4 px-5 py-5 sm:px-10">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={index === 0}
            className="border-2 border-paper/50 px-5 py-2 font-display text-xl font-semibold enabled:hover:border-paper disabled:opacity-30"
          >
            Previous
          </button>

          <div className="flex gap-2" role="group" aria-label="Choose a slide">
            {slides.map((slide, i) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Go to ${slide.title}`}
                aria-current={i === index ? 'step' : undefined}
                className={`h-3 transition-all duration-300 motion-reduce:transition-none ${
                  i === index ? 'w-8 bg-paper' : 'w-3 bg-paper/40 hover:bg-paper/70'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => step(1)}
            disabled={index === last}
            className="bg-paper px-5 py-2 font-display text-xl font-semibold text-field enabled:hover:bg-white disabled:opacity-30"
          >
            Next
          </button>
        </footer>
      </div>

      <p className="sr-only" aria-live="polite">
        {`Slide ${index + 1} of ${slides.length}: ${slides[index].title}`}
      </p>
    </div>
  );
}

function SlideView({ slide, label, offset }: { slide: Slide; label: string; offset: number }) {
  const active = offset === 0;

  return (
    <section
      aria-roledescription="slide"
      aria-label={label}
      inert={!active}
      className="h-full w-full shrink-0 overflow-y-auto px-5 py-4 sm:px-10"
    >
      {/*
        The slide frame moves with the track. This inner panel slides a little
        further and fades, so text drifts at a different speed to the frame:
        a second parallax layer on top of the Pixi one.
      */}
      <div
        className="mx-auto max-w-3xl border border-paper/20 bg-field/85 p-6 backdrop-blur-sm transition-[transform,opacity] duration-700 ease-[cubic-bezier(.65,0,.35,1)] motion-reduce:transition-none sm:p-10"
        style={{ transform: `translateX(${offset * 18}%)`, opacity: active ? 1 : 0 }}
      >
        <h2 className="font-display text-4xl font-extrabold leading-none sm:text-6xl">{slide.title}</h2>
        <p className="mt-4 max-w-prose text-lg">{slide.lead}</p>

        {slide.facts && (
          <dl className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {slide.facts.map((fact) => (
              <div key={fact.label}>
                <dt className="font-display text-2xl font-semibold">{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {slide.table && (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-md text-left">
              <caption className="sr-only">{slide.table.caption}</caption>
              <thead>
                <tr>
                  {slide.table.head.map((heading) => (
                    <th key={heading} scope="col" className="py-2 pr-4 font-display text-xl font-semibold">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slide.table.rows.map((row) => (
                  <tr key={row[0]} className="border-t border-paper/20">
                    {row.map((cell, c) =>
                      c === 0 ? (
                        <th key={c} scope="row" className="py-2 pr-4 font-semibold">
                          {cell}
                        </th>
                      ) : (
                        <td key={c} className="py-2 pr-4">
                          {cell}
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {slide.note && <p className="mt-6 text-paper/80">{slide.note}</p>}

        {slide.cta && (
          <Link
            href="/play"
            className="mt-8 inline-block bg-paper px-7 py-3 font-display text-2xl font-semibold text-field hover:bg-white"
          >
            Start skirmish
          </Link>
        )}
      </div>
    </section>
  );
}