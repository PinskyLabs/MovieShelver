export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipsProps<T extends string> {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'md' | 'lg';
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'lg',
}: ChipsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="grid gap-1 rounded-[10px] bg-surface-muted p-1 dark:bg-surface-muted-dark"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={`flex items-center justify-center rounded-[6px] px-2 font-medium whitespace-nowrap transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark ${
              size === 'lg' ? 'min-h-[48px] text-[14px]' : 'min-h-[44px] text-[13px]'
            } ${
              selected
                ? 'bg-surface text-ink shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#2F2C27] dark:text-ink-dark dark:shadow-[0_1px_4px_rgba(0,0,0,0.35)]'
                : 'text-ink-muted hover:text-ink dark:text-ink-muted-dark dark:hover:text-ink-dark'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
