'use client';

import { useEffect, useRef } from 'react';
import { ParallaxBackdrop } from '@/renderer/ParallaxBackdrop';

interface Props {
  /** Current slide index. The backdrop glides to it. */
  progress: number;
  slideCount: number;
}

/**
 * Mounts the PixiJS parallax backdrop. Load it with next/dynamic and
 * `ssr: false` (see HowToPlayClient) so Pixi never runs on the server.
 */
export default function ParallaxCanvas({ progress, slideCount }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const backdrop = useRef<ParallaxBackdrop | null>(null);

  // Create and destroy the Pixi scene. Strict Mode mounts twice in dev, and
  // ParallaxBackdrop cleans up safely even if destroyed mid-start.
  useEffect(() => {
    const element = host.current;
    if (!element) return;

    const instance = new ParallaxBackdrop(slideCount);
    backdrop.current = instance;
    instance.mount(element);

    return () => {
      instance.destroy();
      backdrop.current = null;
    };
  }, [slideCount]);

  // Runs after the effect above on first mount, so the backdrop starts on the right slide.
  useEffect(() => {
    backdrop.current?.setProgress(progress);
  }, [progress]);

  return <div ref={host} aria-hidden="true" className="absolute inset-0" />;
}