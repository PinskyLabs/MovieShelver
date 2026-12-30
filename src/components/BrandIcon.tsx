interface BrandIconProps {
  className?: string;
}

export function BrandIcon({ className = 'w-7 h-7' }: BrandIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect
        width="64"
        height="64"
        rx="15"
        className="fill-[#EDE9E0] dark:fill-[#26231F]"
      />
      <g transform="translate(0, 1)">
        {/* Left upright book */}
        <rect
          x="16.5"
          y="18.5"
          width="8.5"
          height="25"
          rx="2"
          className="fill-[#3A6660] dark:fill-[#6FA8A0]"
        />
        {/* Middle film strip / tall volume */}
        <rect
          x="27"
          y="14.5"
          width="9"
          height="29"
          rx="2"
          className="fill-[#26231F] dark:fill-[#E8E4DC]"
        />
        <rect x="28.8" y="18" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="28.8" y="22.8" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="28.8" y="27.6" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="28.8" y="32.4" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="32.6" y="18" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="32.6" y="22.8" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="32.6" y="27.6" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        <rect x="32.6" y="32.4" width="1.6" height="2.2" rx="0.5" className="fill-[#F7F5F0] dark:fill-[#1E1C19]" opacity="0.65" />
        {/* Right slightly leaning book */}
        <g transform="rotate(6 42 43.5)">
          <rect
            x="38"
            y="21.5"
            width="8.2"
            height="22"
            rx="2"
            className="fill-[#B6A58A] dark:fill-[#A8967A]"
          />
        </g>
        {/* Shelf line */}
        <rect
          x="12"
          y="44.8"
          width="40"
          height="3.2"
          rx="1.6"
          className="fill-[#26231F] dark:fill-[#E8E4DC]"
        />
      </g>
    </svg>
  );
}
