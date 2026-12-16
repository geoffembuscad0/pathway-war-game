'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * A normal next/link to /play that also starts downloading the game screen
 * (and Pixi) as soon as the player hovers, focuses or touches it. By the time
 * they click, the code is usually cached and the loading screen is brief.
 */
export default function StartLink(props: ComponentProps<typeof Link>) {
  const warm = (): void => {
    void import('./GameCanvas');
  };

  return <Link {...props} onPointerEnter={warm} onFocus={warm} onTouchStart={warm} />;
}