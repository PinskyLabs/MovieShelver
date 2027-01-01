import { forwardRef, useMemo } from 'react';
import type { Entry } from '../types';
import { getPlaceholderPalette } from '../utils/color';
import { formatLongDate } from '../utils/date';
import { formatRuntime, formatSeasonRanges, formatYearDisplay } from '../utils/format';
import { getTypeLabel } from '../utils/summary';

export type ShareCardStyle = 'light' | 'dark';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;
const BASE_ARTWORK_HEIGHT = 742; // ~55% of 1350px
const BASE_FADE_HEIGHT = 360;
const MAX_REMARK_CHARS = 140;

export const SHARE_CARD_COLORS: Record<
  ShareCardStyle,
  {
    bg: string;
    bgRgb: string;
    text: string;
    muted: string;
    remark: string;
    divider: string;
    starFill: string;
    starEmpty: string;
    chipBg: string;
    chipText: string;
  }
> = {
  light: {
    bg: '#F7F5F0',
    bgRgb: '247, 245, 240',
    text: '#1F1D1A',
    muted: '#666058',
    remark: '#332F2A',
    divider: 'rgba(31, 29, 26, 0.1)',
    starFill: '#D99416',
    starEmpty: '#C7BFB1',
    chipBg: '#E5EEEC',
    chipText: '#2E5D57',
  },
  dark: {
    bg: '#141311',
    bgRgb: '20, 19, 17',
    text: '#F2EFE9',
    muted: '#A6A097',
    remark: '#E4DFD6',
    divider: 'rgba(255, 255, 255, 0.1)',
    starFill: '#EAB33C',
    starEmpty: '#4F4940',
    chipBg: '#20312E',
    chipText: '#8EC9C0',
  },
};

interface ShareCardProps {
  entry: Entry;
  timesCount: number;
  artworkDataUrl: string | null;
  includeRemark: boolean;
  cardStyle: ShareCardStyle;
  /** Render width in whole pixels. Defaults to 1080 for PNG export. */
  cardWidth?: number;
}

function truncateRemark(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= MAX_REMARK_CHARS) return cleaned;
  const slice = cleaned.slice(0, MAX_REMARK_CHARS).trimEnd();
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = lastSpace > MAX_REMARK_CHARS - 28 ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.replace(/[.,;:\-–—]+$/, '')}…`;
}

function buildMetaLine(entry: Entry): string {
  const parts: string[] = [getTypeLabel(entry.type, false)];

  const yearDisplay =
    entry.type === 'tv'
      ? formatYearDisplay(entry.releaseYear)
      : formatYearDisplay(entry.releaseYear)?.slice(0, 4);
  if (yearDisplay) parts.push(yearDisplay);

  if (entry.type === 'movie') {
    const runtime = formatRuntime(entry.runtimeMinutes);
    if (runtime) parts.push(runtime);
  } else if (entry.type === 'tv') {
    if (entry.totalSeasons && entry.totalSeasons > 0) {
      parts.push(`${entry.totalSeasons} ${entry.totalSeasons === 1 ? 'season' : 'seasons'}`);
    }
  } else if (entry.type === 'book') {
    if (entry.pageCount && entry.pageCount > 0) {
      const pages = Math.round(entry.pageCount);
      parts.push(`${pages} ${pages === 1 ? 'page' : 'pages'}`);
    }
    const author = entry.authors?.length ? entry.authors[0] : entry.creator?.trim();
    if (author) parts.push(author);
  }

  return parts.join(' · ');
}

function buildDateLine(entry: Entry): string {
  const verb = entry.type === 'book' ? 'Read on' : 'Watched on';
  const dateText = `${verb} ${formatLongDate(entry.consumedAt)}`;
  if (entry.type === 'tv' && entry.watchedSeasons && entry.watchedSeasons.length > 0) {
    return `${dateText} · ${formatSeasonRanges(entry.watchedSeasons)}`;
  }
  return dateText;
}

function StarIcon({
  size,
  filled,
  emptyColor,
  fillColor,
}: {
  size: number;
  filled: boolean;
  emptyColor: string;
  fillColor: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <path
        d="M12 2.4l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.29l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
        fill={filled ? fillColor : 'none'}
        stroke={filled ? fillColor : emptyColor}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CardBrandLogo({ size, isDark }: { size: number; isDark: boolean }) {
  const tileBg = isDark ? '#26231F' : '#EDE9E0';
  const bookTeal = isDark ? '#6FA8A0' : '#3A6660';
  const mainInk = isDark ? '#E8E4DC' : '#26231F';
  const sprocket = isDark ? '#1E1C19' : '#F7F5F0';
  const leanBook = isDark ? '#A8967A' : '#B6A58A';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="15" fill={tileBg} />
      <g transform="translate(0, 1)">
        <rect x="16.5" y="18.5" width="8.5" height="25" rx="2" fill={bookTeal} />
        <rect x="27" y="14.5" width="9" height="29" rx="2" fill={mainInk} />
        <rect x="28.8" y="18" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="28.8" y="22.8" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="28.8" y="27.6" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="28.8" y="32.4" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="32.6" y="18" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="32.6" y="22.8" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="32.6" y="27.6" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <rect x="32.6" y="32.4" width="1.6" height="2.2" rx="0.5" fill={sprocket} opacity="0.65" />
        <g transform="rotate(6 42 43.5)">
          <rect x="38" y="21.5" width="8.2" height="22" rx="2" fill={leanBook} />
        </g>
        <rect x="12" y="44.8" width="40" height="3.2" rx="1.6" fill={mainInk} />
      </g>
    </svg>
  );
}

/**
 * Portrait 4:5 shareable entry card.
 * Renders directly at whole-pixel `cardWidth` (default 1080×1350 for PNG export)
 * so previews avoid fractional CSS transform scaling and seams never appear.
 */
export const ShareCard = forwardRef<HTMLDivElement, ShareCardProps>(function ShareCard(
  {
    entry,
    timesCount,
    artworkDataUrl,
    includeRemark,
    cardStyle,
    cardWidth = SHARE_CARD_WIDTH,
  },
  ref
) {
  const isDark = cardStyle === 'dark';
  const colors = SHARE_CARD_COLORS[cardStyle];

  // Whole-pixel sizing derived from requested cardWidth
  const width = Math.max(1, Math.round(cardWidth));
  const height = Math.round((width * SHARE_CARD_HEIGHT) / SHARE_CARD_WIDTH);
  const ratio = width / SHARE_CARD_WIDTH;
  const px = (base: number, min = 0) => Math.max(min, Math.round(base * ratio));

  const artworkHeight = px(BASE_ARTWORK_HEIGHT, 1);
  const fadeHeight = px(BASE_FADE_HEIGHT, 1);
  const titlePullUp = px(108, 1);
  const sidePad = px(72, 12);
  const bottomPad = px(56, 12);
  const starSize = px(42, 12);
  const logoSize = px(54, 16);
  const dividerHeight = px(2, 1);

  const palette = useMemo(() => getPlaceholderPalette(entry.title), [entry.title]);
  const placeholderBg = isDark ? palette.darkBg : palette.lightBg;
  const placeholderLetterColor = isDark ? palette.darkText : palette.lightText;
  const firstLetter = (entry.title.trim().charAt(0) || '?').toUpperCase();

  const metaLine = useMemo(() => buildMetaLine(entry), [entry]);
  const dateLine = useMemo(() => buildDateLine(entry), [entry]);
  const hasRemark = entry.remarks.trim().length > 0;
  const displayRemark = useMemo(
    () => (hasRemark ? truncateRemark(entry.remarks) : ''),
    [hasRemark, entry.remarks]
  );

  // Single exact gradient definition using SHARE_CARD_COLORS[cardStyle]
  const fadeGradient = `linear-gradient(to bottom, transparent 0%, rgba(${colors.bgRgb}, 0.15) 35%, rgba(${colors.bgRgb}, 0.65) 65%, rgba(${colors.bgRgb}, 0.92) 85%, ${colors.bg} 94%, ${colors.bg} 100%)`;

  return (
    <div
      ref={ref}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: colors.bg,
        color: colors.text,
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        fontFamily:
          '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        boxSizing: 'border-box',
      }}
    >
      {/* Unclipped artwork wrapper so the fade overlay overlaps 2px below the image bottom edge */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: `${artworkHeight}px`,
          flexShrink: 0,
        }}
      >
        {/* Clipped artwork container: fixed whole-pixel height, overflow hidden */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            backgroundColor: placeholderBg,
            transform: 'translateZ(0)',
            backfaceVisibility: 'hidden',
          }}
        >
          {artworkDataUrl ? (
            <img
              src={artworkDataUrl}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'top',
                display: 'block',
                transform: 'translateZ(0)',
                backfaceVisibility: 'hidden',
              }}
            />
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingBottom: `${px(90)}px`,
                backgroundColor: placeholderBg,
              }}
            >
              <span
                style={{
                  fontFamily: '"Fraunces", Georgia, "Times New Roman", serif',
                  fontSize: `${px(340, 48)}px`,
                  fontWeight: 600,
                  lineHeight: 1,
                  color: placeholderLetterColor,
                  opacity: 0.22,
                  userSelect: 'none',
                }}
              >
                {firstLetter}
              </span>
            </div>
          )}
        </div>

        {/* Vertical fade overlay extending 2px BELOW the artwork container's bottom edge */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: '-2px',
            height: `${fadeHeight}px`,
            background: fadeGradient,
            pointerEvents: 'none',
            zIndex: 1,
            transform: 'translateZ(0)',
            backfaceVisibility: 'hidden',
          }}
        />
      </div>

      {/* Solid text block seamlessly meeting and overlapping the bottom seam with box-shadow */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          marginTop: 0,
          backgroundColor: colors.bg,
          boxShadow: `0 -2px 0 ${colors.bg}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          paddingLeft: `${sidePad}px`,
          paddingRight: `${sidePad}px`,
          paddingBottom: `${bottomPad}px`,
          paddingTop: 0,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'relative',
            zIndex: 3,
            marginTop: `${-titlePullUp}px`,
            display: 'flex',
            flexDirection: 'column',
            gap: `${px(22, 4)}px`,
          }}
        >
          {/* Title */}
          <h2
            style={{
              margin: 0,
              fontFamily: '"Fraunces", Georgia, "Times New Roman", serif',
              fontSize: `${px(72, 16)}px`,
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: '-0.02em',
              color: colors.text,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              wordBreak: 'break-word',
            }}
          >
            {entry.title}
          </h2>

          {/* Meta line */}
          <p
            style={{
              margin: 0,
              fontSize: `${px(32, 9)}px`,
              fontWeight: 500,
              lineHeight: 1.3,
              color: colors.muted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {metaLine}
          </p>

          {/* Rating stars + optional times counter chip */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: `${px(20, 6)}px`,
              paddingTop: `${px(4, 1)}px`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: `${px(8, 2)}px` }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <StarIcon
                  key={star}
                  size={starSize}
                  filled={star <= entry.rating}
                  fillColor={colors.starFill}
                  emptyColor={colors.starEmpty}
                />
              ))}
            </div>

            {timesCount >= 2 && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: `${px(6, 2)}px ${px(16, 5)}px`,
                  borderRadius: '999px',
                  backgroundColor: colors.chipBg,
                  color: colors.chipText,
                  fontSize: `${px(24, 8)}px`,
                  fontWeight: 700,
                  lineHeight: 1,
                }}
              >
                x{timesCount}
              </span>
            )}
          </div>

          {/* Watched / Read date (+ seasons for TV) */}
          <p
            style={{
              margin: 0,
              fontSize: `${px(32, 9)}px`,
              fontWeight: 500,
              lineHeight: 1.35,
              color: colors.muted,
            }}
          >
            {dateLine}
          </p>

          {/* Optional quoted remark in serif */}
          {includeRemark && hasRemark && (
            <p
              style={{
                margin: 0,
                marginTop: `${px(10, 2)}px`,
                fontFamily: '"Fraunces", Georgia, "Times New Roman", serif',
                fontSize: `${px(32, 9)}px`,
                fontWeight: 500,
                fontStyle: 'italic',
                lineHeight: 1.42,
                color: colors.remark,
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                wordBreak: 'break-word',
              }}
            >
              “{displayRemark}”
            </p>
          )}
        </div>

        {/* Minimalist MovieShelver footer */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: `${px(24, 6)}px`,
            marginTop: `${px(32, 8)}px`,
          }}
        >
          <div
            style={{
              width: '100%',
              height: `${dividerHeight}px`,
              backgroundColor: colors.divider,
            }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: `${px(20, 6)}px`,
            }}
          >
            <CardBrandLogo size={logoSize} isDark={isDark} />
            <span
              style={{
                fontFamily: '"Fraunces", Georgia, "Times New Roman", serif',
                fontSize: `${px(36, 11)}px`,
                fontWeight: 600,
                lineHeight: 1,
                letterSpacing: '-0.01em',
                color: colors.muted,
              }}
            >
              MovieShelver
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
