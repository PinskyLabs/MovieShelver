import { useEffect, type ReactNode } from 'react';
import { CONFIG } from '../config';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  fullHeight?: boolean;
  header?: ReactNode;
  zIndexClass?: string;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  fullHeight = false,
  header,
  zIndexClass = 'z-50',
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-end justify-center`}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Details'}
    >
      {/* Backdrop scrim */}
      <button
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/45 backdrop-blur-[2px] cursor-default"
      />

      {/* Sheet container constrained to phone-width shell */}
      <div
        className={`animate-sheet-up relative z-10 flex w-full flex-col rounded-t-[24px] bg-surface text-ink shadow-[0_-10px_40px_rgba(0,0,0,0.16)] dark:bg-surface-dark dark:text-ink-dark dark:shadow-[0_-12px_40px_rgba(0,0,0,0.45)] ${
          fullHeight
            ? 'h-[calc(100dvh-env(safe-area-inset-top,0px)-8px)] max-h-[100dvh]'
            : 'max-h-[90dvh]'
        }`}
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        <div className="flex shrink-0 justify-center pt-2.5 pb-1">
          <div className="h-1 w-10 rounded-full bg-[#D8D2C8] dark:bg-[#3F3A33]" />
        </div>

        {header && <div className="shrink-0">{header}</div>}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 pt-2 pb-2">
          {children}
          <div
            aria-hidden="true"
            className="shrink-0"
            style={{ height: 'calc(env(safe-area-inset-bottom, 0px) + 1.75rem)' }}
          />
        </div>
      </div>
    </div>
  );
}
