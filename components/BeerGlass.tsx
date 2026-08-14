'use client';

import { useEffect, useState } from 'react';

/**
 * A pint glass that fills with the group's progress.
 *
 * Hand-rolled SVG rather than a chart library: it is one shape, and this way
 * the foam line can wobble and the fill can animate on mount without pulling
 * in a charting dependency for a single meter.
 */
export function BeerGlass({ percent, className = '' }: { percent: number; className?: string }) {
  const [fill, setFill] = useState(0);

  // Animate from empty on mount so the number and the liquid rise together.
  useEffect(() => {
    const timer = requestAnimationFrame(() => setFill(percent));
    return () => cancelAnimationFrame(timer);
  }, [percent]);

  const clamped = Math.max(0, Math.min(100, fill));

  // Glass interior in SVG user units.
  const top = 18;
  const bottom = 250;
  const height = bottom - top;
  const liquidTop = bottom - (height * clamped) / 100;

  return (
    <svg
      viewBox="0 0 160 280"
      className={className}
      role="img"
      aria-label={`Beer glass filled to ${Math.round(percent)} percent`}
    >
      <defs>
        {/* Tapered pint shape, reused as both the clip and the outline. */}
        <clipPath id="glass-interior">
          <path d="M30 18 L130 18 L118 250 Q118 262 106 262 L54 262 Q42 262 42 250 Z" />
        </clipPath>

        <linearGradient id="beer-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffc247" />
          <stop offset="55%" stopColor="#f0a020" />
          <stop offset="100%" stopColor="#c47812" />
        </linearGradient>

        <linearGradient id="glass-sheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="22%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="78%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.10" />
        </linearGradient>
      </defs>

      <g clipPath="url(#glass-interior)">
        {/* Empty glass behind the liquid. */}
        <rect x="0" y="0" width="160" height="280" fill="#1a1409" />

        <g
          style={{
            transform: `translateY(${liquidTop - bottom}px)`,
            transition: 'transform 1.1s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <rect x="0" y={bottom} width="160" height={height + 40} fill="url(#beer-fill)" />

          {/* Foam cap, only once there is something to sit on. */}
          {clamped > 1 && (
            <g className="animate-foam-bob">
              <ellipse cx="80" cy={bottom} rx="70" ry="9" fill="#fdf3d8" opacity="0.95" />
              <ellipse cx="52" cy={bottom - 4} rx="20" ry="8" fill="#fffdf6" opacity="0.9" />
              <ellipse cx="98" cy={bottom - 5} rx="24" ry="9" fill="#fffdf6" opacity="0.85" />
            </g>
          )}
        </g>

        {/* Bubbles, staggered so they do not pulse in unison. */}
        {clamped > 6 &&
          [
            { cx: 60, delay: '0s', r: 3 },
            { cx: 92, delay: '1.1s', r: 2.2 },
            { cx: 76, delay: '2.3s', r: 2.6 },
            { cx: 108, delay: '1.7s', r: 1.8 },
          ].map((bubble) => (
            <circle
              key={bubble.cx}
              cx={bubble.cx}
              r={bubble.r}
              fill="#fff6dd"
              opacity="0.5"
              style={{ animation: `bubble-rise 4s ${bubble.delay} ease-in infinite` }}
            >
              <animate
                attributeName="cy"
                from={bottom - 10}
                to={liquidTop + 12}
                dur="4s"
                begin={bubble.delay}
                repeatCount="indefinite"
              />
            </circle>
          ))}

        <rect x="0" y="0" width="160" height="280" fill="url(#glass-sheen)" />
      </g>

      <path
        d="M30 18 L130 18 L118 250 Q118 262 106 262 L54 262 Q42 262 42 250 Z"
        fill="none"
        stroke="#3a2e1c"
        strokeWidth="3"
      />
      <line x1="30" y1="18" x2="130" y2="18" stroke="#57462b" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
