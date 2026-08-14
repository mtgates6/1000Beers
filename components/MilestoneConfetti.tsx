'use client';

import { useEffect } from 'react';
import confetti from 'canvas-confetti';

/** Fires once on mount. Amber and foam, obviously. */
export function MilestoneConfetti() {
  useEffect(() => {
    // Honour reduced-motion: a screenful of flying particles is exactly what
    // that setting exists to prevent.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const colors = ['#f0a020', '#ffc247', '#fdf3d8', '#ffffff'];
    const end = Date.now() + 1400;

    confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 }, colors });

    const interval = window.setInterval(() => {
      if (Date.now() > end) {
        window.clearInterval(interval);
        return;
      }
      confetti({ particleCount: 24, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors });
      confetti({ particleCount: 24, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors });
    }, 220);

    return () => window.clearInterval(interval);
  }, []);

  return null;
}
