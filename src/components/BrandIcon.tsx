import type { CSSProperties } from 'react';
import brandLogoUrl from '../assets/brand-logo.png?inline';

interface BrandIconProps {
  className?: string;
  size?: number;
  style?: CSSProperties;
}

/**
 * Full-color MovieShelver app logo rendered from assets/logo-source.png
 * on a rounded solid #000000 tile matching the launcher icon.
 */
export function BrandIcon({ className = 'h-8 w-8', size, style }: BrandIconProps) {
  const dimensionStyle: CSSProperties = size
    ? {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.max(4, Math.round(size * 0.22))}px`,
        padding: `${Math.max(2, Math.round(size * 0.11))}px`,
        backgroundColor: '#000000',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxSizing: 'border-box',
        ...style,
      }
    : {
        backgroundColor: '#000000',
        ...style,
      };

  return (
    <span
      className={
        size
          ? className
          : `inline-flex items-center justify-center rounded-[8px] p-[3px] ${className}`
      }
      style={dimensionStyle}
      aria-hidden="true"
    >
      <img
        src={brandLogoUrl}
        alt=""
        draggable={false}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </span>
  );
}
