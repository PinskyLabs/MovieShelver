import { Check } from 'lucide-react';

interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-toast-in pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] left-1/2 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-2xl bg-[#1F1D1A] px-4 py-3 text-[13px] font-medium text-[#F7F5F0] shadow-[0_8px_24px_rgba(0,0,0,0.22)] dark:bg-[#EAE6DE] dark:text-[#1A1815]"
    >
      <Check className="h-4 w-4 shrink-0 text-[#8EC9C0] dark:text-[#2E5D57]" strokeWidth={2.4} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
