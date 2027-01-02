import { AlertCircle, Check } from 'lucide-react';

export interface ToastState {
  message: string;
  variant?: 'default' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastState | null;
  onDismiss?: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const isError = toast.variant === 'error';
  const hasAction = Boolean(toast.actionLabel && toast.onAction);

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`animate-toast-in fixed bottom-[calc(var(--bottom-bar-height)+env(safe-area-inset-bottom,0px)+var(--fab-gap))] left-1/2 z-[80] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-2xl bg-[#1F1D1A] px-4 py-3 text-[13px] font-medium text-[#F7F5F0] shadow-[0_8px_24px_rgba(0,0,0,0.22)] dark:bg-[#EAE6DE] dark:text-[#1A1815] ${
        hasAction ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {isError ? (
        <AlertCircle
          className="h-4 w-4 shrink-0 text-[#F09A90] dark:text-[#A63D34]"
          strokeWidth={2.2}
          aria-hidden="true"
        />
      ) : (
        <Check
          className="h-4 w-4 shrink-0 text-[#8EC9C0] dark:text-[#2E5D57]"
          strokeWidth={2.4}
          aria-hidden="true"
        />
      )}
      <span className="min-w-0">{toast.message}</span>
      {hasAction && (
        <button
          type="button"
          onClick={() => {
            const action = toast.onAction;
            onDismiss?.();
            action?.();
          }}
          className="ml-1 shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[12px] font-semibold text-[#8EC9C0] transition-colors hover:bg-white/25 dark:bg-black/10 dark:text-[#2E5D57] dark:hover:bg-black/15"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
}
