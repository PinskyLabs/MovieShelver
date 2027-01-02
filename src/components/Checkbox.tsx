import { Check } from 'lucide-react';

interface CheckboxControlProps {
  checked: boolean;
  className?: string;
}

/**
 * Shared visual checkbox driven purely by CSS theme tokens.
 */
export function CheckboxControl({ checked, className = '' }: CheckboxControlProps) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-[background-color,border-color,transform] duration-[180ms] ease-out group-active:scale-95 ${
        checked
          ? 'border-[var(--control-checkbox-on-border)] bg-[var(--control-checkbox-on-bg)] text-[var(--control-checkbox-on-check)]'
          : 'border-[var(--control-checkbox-off-border)] bg-[var(--control-checkbox-off-bg)] text-transparent'
      } ${className}`}
    >
      <Check
        className={`h-4 w-4 transition-[opacity,transform] duration-[180ms] ease-out ${
          checked ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
        }`}
        strokeWidth={2.8}
        aria-hidden="true"
      />
    </span>
  );
}

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Standalone accessible checkbox button with a 48 × 48 px minimum tap target.
 */
export function Checkbox({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  className = '',
}: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--control-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <CheckboxControl checked={checked} />
    </button>
  );
}
