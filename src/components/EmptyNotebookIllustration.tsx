export function EmptyNotebookIllustration({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle grounded shadow */}
      <ellipse
        cx="90"
        cy="104"
        rx="58"
        ry="6"
        fill="currentColor"
        className="text-[#DCD6CA] dark:text-[#23201C]"
      />

      {/* Notebook cover back */}
      <rect
        x="48"
        y="18"
        width="84"
        height="82"
        rx="10"
        fill="currentColor"
        className="text-[#D8E2DF] dark:text-[#263431]"
      />

      {/* Notebook page surface */}
      <rect
        x="53"
        y="15"
        width="76"
        height="82"
        rx="8"
        fill="currentColor"
        stroke="#C9C2B6"
        strokeWidth="1.5"
        className="text-[#FFFCF6] dark:text-[#201D19] dark:stroke-[#3A352E]"
      />

      {/* Spiral rings on left edge */}
      {[28, 43, 58, 73, 88].map((cy) => (
        <g key={cy}>
          <circle
            cx="57"
            cy={cy}
            r="2.6"
            fill="currentColor"
            className="text-[#D8D1C4] dark:text-[#3A352E]"
          />
          <path
            d={`M46 ${cy}H57`}
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="text-[#9E978B] dark:text-[#5E584E]"
          />
        </g>
      ))}

      {/* Ruled blank lines */}
      {[34, 48, 62, 76].map((y, idx) => (
        <line
          key={y}
          x1="69"
          y1={y}
          x2={idx === 3 ? 101 : 116}
          y2={y}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-[#E6E0D5] dark:text-[#322E28]"
        />
      ))}

      {/* Small bookmark ribbon */}
      <path
        d="M111 15H120V31L115.5 27.5L111 31V15Z"
        fill="currentColor"
        className="text-accent/80 dark:text-accent-dark/80"
      />

      {/* Quiet floating pencil */}
      <g transform="translate(132 58) rotate(22)">
        <rect
          x="0"
          y="0"
          width="8"
          height="32"
          rx="2.5"
          fill="currentColor"
          className="text-[#B87A24]/70 dark:text-[#E2AF5E]/70"
        />
        <path
          d="M0 30L4 39L8 30H0Z"
          fill="currentColor"
          className="text-[#E8DCC7] dark:text-[#6B6153]"
        />
        <path
          d="M2.6 35.8L4 39L5.4 35.8H2.6Z"
          fill="currentColor"
          className="text-[#3C3730] dark:text-[#E5DFD3]"
        />
      </g>
    </svg>
  );
}
