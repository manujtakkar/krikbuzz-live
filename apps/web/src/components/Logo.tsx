/** The mark: three stumps that rise like a score, and the ball that comes at them. The same as in `icon.svg`. */
export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={`shrink-0 rounded-[24%] ${className}`} aria-hidden="true">
      <rect width="512" height="512" fill="#ffc53d" />
      <g fill="#0d0e1f" transform="translate(62 14) skewX(-12)">
        <rect x="124" y="268" width="72" height="150" rx="20" />
        <rect x="220" y="196" width="72" height="222" rx="20" />
        <rect x="316" y="100" width="72" height="318" rx="20" />
      </g>
      <g transform="rotate(38 172 158)">
        <circle cx="172" cy="158" r="76" fill="#e0265f" stroke="#ffc53d" strokeWidth="16" />
        <path
          d="M172 92v132M158 117h27M158 138h27M158 158h27M158 178h27M158 199h27"
          stroke="#fff6ea"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** The mark with the name, for the top of a page. */
export function Logo({ markClass = "size-8" }: { markClass?: string }) {
  return (
    <span className="flex items-center gap-2.5 whitespace-nowrap">
      <Mark className={markClass} />
      <span>
        Krikbuzz <span className="text-lamp">Live</span>
      </span>
    </span>
  );
}
