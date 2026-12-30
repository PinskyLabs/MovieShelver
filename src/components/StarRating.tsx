import { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingDisplayProps {
  rating: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function StarRatingDisplay({
  rating,
  size = 'sm',
  className = '',
}: StarRatingDisplayProps) {
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5';
  return (
    <div
      className={`inline-flex items-center gap-0.5 ${className}`}
      role="img"
      aria-label={`Rated ${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= rating;
        return (
          <Star
            key={star}
            className={`${iconClass} ${
              filled
                ? 'fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark'
                : 'fill-transparent text-[#CFC8BC] dark:text-[#454038]'
            }`}
            strokeWidth={1.75}
          />
        );
      })}
    </div>
  );
}

interface StarRatingInputProps {
  value: number;
  onChange: (rating: number) => void;
  id?: string;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Forgettable',
  2: 'Okay',
  3: 'Good',
  4: 'Stayed with me',
  5: 'Deeply impactful',
};

export function StarRatingInput({ value, onChange, id }: StarRatingInputProps) {
  const [poppedStar, setPoppedStar] = useState<number | null>(null);

  const handleSelect = (star: number) => {
    setPoppedStar(star);
    onChange(star);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(10);
      } catch {
        // Ignore if unsupported
      }
    }
    window.setTimeout(() => {
      setPoppedStar((current) => (current === star ? null : current));
    }, 300);
  };

  return (
    <div id={id} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-1" role="radiogroup" aria-label="Impact rating">
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= value;
          const isPopping = poppedStar === star;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} ${star === 1 ? 'star' : 'stars'}: ${RATING_LABELS[star]}`}
              onClick={() => handleSelect(star)}
              className="flex min-h-[52px] min-w-[52px] flex-1 items-center justify-center rounded-2xl transition-transform duration-150 active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark"
            >
              <Star
                className={`h-8 w-8 transition-colors duration-150 ${
                  active
                    ? 'fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark'
                    : 'fill-transparent text-[#C8C0B3] dark:text-[#4E483F]'
                } ${isPopping ? 'animate-star-pop' : ''}`}
                strokeWidth={1.6}
              />
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-ink-muted dark:text-ink-muted-dark min-h-[18px]">
        <span>{value > 0 ? RATING_LABELS[value] : 'Tap a star to rate'}</span>
        {value > 0 && <span className="tabular-nums font-medium">{value} / 5</span>}
      </div>
    </div>
  );
}
