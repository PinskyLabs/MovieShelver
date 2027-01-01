import { useEffect } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  zIndexClass?: string;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
  zIndexClass = 'z-[70]',
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-5`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
    >
      <button
        type="button"
        aria-label="Dismiss dialog"
        onClick={onCancel}
        className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px] cursor-default"
      />
      <div className="animate-fade-in relative z-10 w-full max-w-[360px] rounded-[24px] bg-surface p-6 text-ink shadow-[0_16px_48px_rgba(0,0,0,0.24)] dark:bg-surface-dark dark:text-ink-dark dark:shadow-[0_18px_50px_rgba(0,0,0,0.6)]">
        <h3
          id="confirm-dialog-title"
          className="font-display text-[20px] font-semibold leading-tight"
        >
          {title}
        </h3>
        <p
          id="confirm-dialog-desc"
          className="mt-2.5 text-[14px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark"
        >
          {description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] rounded-xl bg-surface-muted px-4 text-[14px] font-medium text-ink transition-colors hover:bg-[#E7E2D8] active:scale-[0.98] dark:bg-surface-muted-dark dark:text-ink-dark dark:hover:bg-[#332F2A]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[48px] rounded-xl px-5 text-[14px] font-semibold transition-colors active:scale-[0.98] ${
              destructive
                ? 'bg-[#B13D33] text-white hover:bg-[#99332B] dark:bg-[#D15B51] dark:text-[#180C0B]'
                : 'bg-accent text-white hover:bg-accent-hover dark:bg-accent-dark dark:text-[#121C1A]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
