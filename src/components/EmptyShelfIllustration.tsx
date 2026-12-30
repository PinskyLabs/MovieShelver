interface EmptyShelfIllustrationProps {
  className?: string;
}

export function EmptyShelfIllustration({ className = 'w-40 h-28' }: EmptyShelfIllustrationProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 180 120"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle ghost outlines of two standing items */}
      <rect
        x="42"
        y="34"
        width="22"
        height="52"
        rx="5"
        fill="none"
        strokeDasharray="4 4"
        strokeWidth="1.75"
        className="stroke-[#C9C2B6] dark:stroke-[#454038]"
      />
      <rect
        x="70"
        y="24"
        width="24"
        height="62"
        rx="5"
        className="fill-[#ECE8DF] dark:fill-[#26231F]"
      />
      <g transform="rotate(10 112 86)">
        <rect
          x="102"
          y="42"
          width="20"
          height="44"
          rx="5"
          fill="none"
          strokeDasharray="4 4"
          strokeWidth="1.75"
          className="stroke-[#C9C2B6] dark:stroke-[#454038]"
        />
      </g>
      {/* Main shelf board */}
      <rect
        x="18"
        y="88"
        width="144"
        height="8"
        rx="4"
        className="fill-[#D4CEC2] dark:fill-[#3C3730]"
      />
      {/* Shelf brackets */}
      <path
        d="M42 96 L42 108 M138 96 L138 108"
        strokeWidth="3.5"
        strokeLinecap="round"
        className="stroke-[#DED9CE] dark:stroke-[#2E2A25]"
      />
    </svg>
  );
}
