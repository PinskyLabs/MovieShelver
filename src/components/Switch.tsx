import { Check } from 'lucide-react';

interface SwitchControlProps {
  checked: boolean;
  className?: string;
}

/**
 * Shared visual switch track + sliding thumb driven purely by CSS theme tokens.
 * Put `group` on the enclosing interactive `<button role="switch">` so pressing
 * the control smoothly widens the thumb.
 */
export function SwitchControl({ checked, className = '' }: SwitchControlProps) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-full border transition-[background-color,border-color] duration-[180ms] ease-out ${
        checked
          ? 'border-[var(--control-switch-on-border)] bg-[var(--control-switch-on-track)]'
          : 'border-[var(--control-switch-off-border)] bg-[var(--control-switch-off-track)]'
      } ${className}`}
    >
      <span
        className={`pointer-events-none absolute top-1/2 left-[3px] flex h-[20px] w-[20px] -translate-y-1/2 items-center justify-center rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.22)] transition-[transform,width,background-color] duration-[180ms] ease-out group-active:w-[24px] ${
          checked
            ? 'translate-x-[20px] bg-[var(--control-switch-on-thumb)] group-active:translate-x-[16px]'
            : 'translate-x-0 bg-[var(--control-switch-off-thumb)]'
        }`}
      >
        <Check
          className={`h-3 w-3 text-[var(--control-switch-check)] transition-[opacity,transform] duration-[180ms] ease-out ${
            checked ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
          }`}
          strokeWidth={3.2}
          aria-hidden="true"
        />
      </span>
    </span>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Standalone accessible switch button with a 48 × 48 px minimum tap target.
 */
export function Switch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  className = '',
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--control-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <SwitchControl checked={checked} />
    </button>
  );
}
