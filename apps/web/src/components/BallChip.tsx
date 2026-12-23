/** Colour is never the only signal: the label always says what happened. */
export function BallChip({ label, size = "md" }: { label: string; size?: "sm" | "md" }) {
  const isWicket = label.includes("W");
  const runs = Number.parseInt(label, 10);
  const isBoundary = label === "4" || label === "6";
  const look = isWicket
    ? "bg-cherry text-chalk"
    : label === "6"
      ? "bg-lamp text-night"
      : isBoundary
        ? "bg-chalk text-night"
        : runs > 0
          ? "bg-board text-chalk"
          : "bg-pitch text-dust ring-1 ring-inset ring-line";
  const box = size === "sm" ? "h-7 min-w-7 px-1.5 text-sm" : "h-10 min-w-10 px-2 text-lg";
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full font-board leading-none font-extrabold italic ${box} ${look}`}
    >
      <span aria-hidden="true">{label === "." ? "•" : label}</span>
      <span className="sr-only">{spokenLabel(label)}</span>
    </span>
  );
}

export function spokenLabel(label: string): string {
  if (label === ".") return "dot ball";
  if (label === "W") return "wicket";
  return label
    .replace("wd", " wide")
    .replace("nb", " no-ball")
    .replace("lb", " leg-bye")
    .replace(/(\d)b/, "$1 bye")
    .replace("W", " and wicket");
}
