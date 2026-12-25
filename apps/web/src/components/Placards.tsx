import { createRng, type Placard } from "@krikbuzz/shared";
import type { RaisedCard } from "../lib/feed";
import { project, VIEW } from "../lib/ground";
import { seat } from "./GroundScenery";

const LOOK: Record<Placard, { text: string; ink: string; name: string }> = {
  "4": { text: "4", ink: "#1f224a", name: "4, four" },
  "6": { text: "6", ink: "#c2184f", name: "6, six" },
  OUT: { text: "OUT", ink: "#c2184f", name: "Out" },
  "👏": { text: "👏", ink: "#0d0e1f", name: "Clap" },
  "🥁": { text: "🥁", ink: "#0d0e1f", name: "Drums" },
};

/** Cards that fans hold up right now. Each card is one tap by one real fan, somewhere. */
export function RaisedCards({ cards }: { cards: RaisedCard[] }) {
  return (
    <g aria-hidden="true">
      {cards.map(({ id, placard }) => {
        const { x, y } = project(seat(createRng(id * 7919), 58));
        return (
          <g key={id} style={{ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` }}>
            <Card placard={placard} className="raise" />
          </g>
        );
      })}
    </g>
  );
}

/** Your own card, up close, so a tap is answered at once. */
export function MyCard({ placard }: { placard: Placard }) {
  return (
    <g
      aria-hidden="true"
      style={{ transform: `translate(${VIEW.width - 62}px, ${VIEW.height - 4}px) scale(2.3)` }}
    >
      <Card placard={placard} className="raise" />
    </g>
  );
}

function Card({ placard, className }: { placard: Placard; className: string }) {
  const { text, ink } = LOOK[placard];
  const width = text === "OUT" ? 22 : 16;
  return (
    <g className={className}>
      <path d="M0 0V-6" stroke="#f0cfa6" strokeWidth="2" strokeLinecap="round" />
      <rect x={-width / 2} y="-19" width={width} height="14" rx="1.5" fill="#fff6ea" />
      <text y="-8.2" textAnchor="middle" fontSize="11" fontWeight="800" fill={ink} className="font-board">
        {text}
      </text>
    </g>
  );
}

/** The clap is a reaction now. Other clients of the API may still hold up a card for it. */
/** On the dark bar, where the ink of the white cards would be hard to see. */
const BUTTON_INK: Partial<Record<Placard, string>> = { "4": "#fff6ea", "6": "#ffc53d", OUT: "#ff7a9f" };
const CARDS: Placard[] = ["4", "6", "OUT", "🥁"];

export function CardButtons({ onWave, isDisabled }: { onWave(placard: Placard): void; isDisabled: boolean }) {
  return (
    <div role="group" aria-label="Hold up a card" className="contents">
      {CARDS.map((placard) => (
        <button
          key={placard}
          disabled={isDisabled}
          aria-label={LOOK[placard].name}
          onClick={() => onWave(placard)}
          className="grid h-10 min-w-0 flex-1 place-items-center rounded-full loud text-xl leading-none transition-transform not-disabled:hover:bg-board active:scale-90 disabled:opacity-50 sideways:h-8 lg:max-w-12"
          style={{ color: BUTTON_INK[placard] }}
        >
          <span aria-hidden="true" className={placard === "OUT" ? "text-[0.8rem] [font-stretch:80%]" : ""}>
            {LOOK[placard].text}
          </span>
        </button>
      ))}
    </div>
  );
}
