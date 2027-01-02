import type { CSSProperties } from 'react';

interface BrandIconProps {
  className?: string;
  width?: number;
  height?: number;
  style?: CSSProperties;
}

/**
 * Minimalist single-color line-art bookshelf mark matching assets/logo.svg.
 * Uses `currentColor` so it is dark in light mode and white in dark mode.
 */
export function BrandIcon({ className = 'h-6 w-auto', width, height, style }: BrandIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 876 572"
      width={width}
      height={height}
      fill="currentColor"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {/* Film strip frame (left) */}
      <path
        fillRule="evenodd"
        d="
          M 110 0 H 394 A 26 26 0 0 1 420 26 V 405 A 26 26 0 0 1 394 431 H 110 A 26 26 0 0 1 84 405 V 26 A 26 26 0 0 1 110 0 Z
          M 126 31 H 158 A 11 11 0 0 1 169 42 V 72 A 11 11 0 0 1 158 83 H 126 A 11 11 0 0 1 115 72 V 42 A 11 11 0 0 1 126 31 Z
          M 126 110 H 158 A 11 11 0 0 1 169 121 V 151 A 11 11 0 0 1 158 162 H 126 A 11 11 0 0 1 115 151 V 121 A 11 11 0 0 1 126 110 Z
          M 126 189 H 158 A 11 11 0 0 1 169 200 V 230 A 11 11 0 0 1 158 241 H 126 A 11 11 0 0 1 115 230 V 200 A 11 11 0 0 1 126 189 Z
          M 126 268 H 158 A 11 11 0 0 1 169 279 V 309 A 11 11 0 0 1 158 320 H 126 A 11 11 0 0 1 115 309 V 279 A 11 11 0 0 1 126 268 Z
          M 126 347 H 158 A 11 11 0 0 1 169 358 V 388 A 11 11 0 0 1 158 399 H 126 A 11 11 0 0 1 115 388 V 358 A 11 11 0 0 1 126 347 Z
          M 206 29 H 379 A 6 6 0 0 1 385 35 V 197 A 6 6 0 0 1 379 203 H 206 A 6 6 0 0 1 200 197 V 35 A 6 6 0 0 1 206 29 Z
          M 206 231 H 379 A 6 6 0 0 1 385 237 V 397 A 6 6 0 0 1 379 403 H 206 A 6 6 0 0 1 200 397 V 237 A 6 6 0 0 1 206 231 Z
        "
      />

      {/* Upright book (middle) */}
      <path d="M 467 50 H 565 A 15 15 0 0 1 580 65 V 101 H 452 V 65 A 15 15 0 0 1 467 50 Z" />
      <rect x="452" y="119" width="128" height="243" />
      <path d="M 452 380 H 580 V 416 A 15 15 0 0 1 565 431 H 467 A 15 15 0 0 1 452 416 Z" />

      {/* Leaning book (right) */}
      <g transform="rotate(-15.3 706.5 270.5)">
        <path d="M 660.5 110.5 H 752.5 A 18 18 0 0 1 770.5 128.5 V 148.5 H 642.5 V 128.5 A 18 18 0 0 1 660.5 110.5 Z" />
        <rect x="642.5" y="162.5" width="128" height="20" />
        <rect x="642.5" y="196.5" width="128" height="159" />
        <rect x="642.5" y="369.5" width="128" height="18" />
        <path d="M 642.5 401.5 H 770.5 V 412.5 A 18 18 0 0 1 752.5 430.5 H 660.5 A 18 18 0 0 1 642.5 412.5 Z" />
      </g>

      {/* Shelf bar and legs */}
      <rect x="0" y="453" width="876" height="53" rx="26.5" />
      <path d="M 96 498 H 149 V 558 A 14 14 0 0 1 135 572 H 110 A 14 14 0 0 1 96 558 Z" />
      <path d="M 727 498 H 780 V 558 A 14 14 0 0 1 766 572 H 741 A 14 14 0 0 1 727 558 Z" />
    </svg>
  );
}
