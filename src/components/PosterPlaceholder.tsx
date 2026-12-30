import { getPlaceholderPalette } from '../utils/color';
import type { EntryType } from '../types';

interface PosterPlaceholderProps {
  title: string;
  creator?: string;
  releaseYear?: string;
  type?: EntryType;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  isDark: boolean;
  hideText?: boolean;
}

export function PosterPlaceholder({
  title,
  creator,
  releaseYear,
  size = 'md',
  className = '',
  isDark,
  hideText = false,
}: PosterPlaceholderProps) {
  const palette = getPlaceholderPalette(title);
  const bg = isDark ? palette.darkBg : palette.lightBg;
  const text = isDark ? palette.darkText : palette.lightText;
  const muted = isDark ? palette.darkMuted : palette.lightMuted;

  const titleClasses =
    size === 'xs'
      ? 'text-[9px] leading-[1.15] line-clamp-3'
      : size === 'sm'
        ? 'text-[11px] leading-[1.2] line-clamp-3'
        : size === 'lg'
          ? 'text-lg leading-[1.2] line-clamp-4'
          : 'text-[24px] leading-[28px] pl-0 -ml-[2px] line-clamp-2';

  const padClasses =
    size === 'xs'
      ? 'p-1.5'
      : size === 'sm'
        ? 'p-2'
        : size === 'lg'
          ? 'p-5'
          : 'p-3.5';

  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden select-none ${padClasses} ${className}`}
      style={{ backgroundColor: bg, color: text }}
    >
      {/* Subtle spine hairline */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px] opacity-15"
        style={{ backgroundColor: text }}
      />

      {!hideText && (
        <>
          {size !== 'xs' && releaseYear ? (
            <span
              className={`${size === 'lg' ? 'text-xs' : size === 'sm' ? 'text-[10px]' : 'text-[14px]'} font-medium tracking-wide tabular-nums`}
              style={{ color: muted }}
            >
              {releaseYear}
            </span>
          ) : (
            <span />
          )}

          <div className="mt-auto flex flex-col gap-1 text-left">
            <p
              className={`font-display font-medium tracking-tight break-words ${titleClasses}`}
            >
              {title}
            </p>

            {size !== 'xs' && size !== 'sm' && creator ? (
              <p
                className={`${size === 'lg' ? 'text-xs' : 'text-[12px]'} truncate font-medium`}
                style={{ color: muted }}
              >
                {creator}
              </p>
            ) : (
              <div
                className={`${size === 'xs' ? 'h-0.5 w-4' : 'h-0.5 w-6'} rounded-full opacity-30`}
                style={{ backgroundColor: text }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
