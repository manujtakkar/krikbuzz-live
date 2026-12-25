import { MATCH } from "../lib/currentMatch";
import { Icon } from "./TheatreControls";

/** What makes this app different from a scoreboard. */
export const EXTRAS = [
  {
    href: `/what-if${MATCH.record ? `/${MATCH.id}` : ""}`,
    name: "What if?",
    hint: "Change one ball",
    icon: "M4 10h5M9 10l6-5.500M9 10l6 5.500M12 4.500h3v3M12 15.500h3v-3",
  },
  {
    href: `/highlights/${MATCH.id}`,
    name: "Highlights",
    hint: "In slow motion",
    icon: "M4 4.500h12v11H4zM8.500 7.500v5l4-2.500z",
  },
  {
    href: "/room",
    name: "Play with friends",
    hint: "On a big screen",
    icon: "M7 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M2.500 16c.3-2.700 2-4 4.500-4s4.200 1.300 4.500 4M13 6a2.200 2.200 0 1 1 0 4.500M14 12.200c2 .200 3.200 1.500 3.500 3.800",
  },
];

/** One row below the ground on a phone. Wide screens have the same links at the top. */
export function ExtrasRow() {
  return (
    <nav aria-label="More to do" className="mb-3 grid grid-cols-3 gap-2 lg:hidden">
      {EXTRAS.map(({ href, name, hint, icon }) => (
        <a
          key={href}
          href={href}
          className="grid content-start gap-1 rounded-2xl bg-pitch p-3 hover:bg-board"
        >
          <Icon path={icon} className="size-5 text-lamp" />
          <span className="text-sm leading-tight font-semibold">{name}</span>
          <span className="text-xs leading-tight text-dust">{hint}</span>
        </a>
      ))}
    </nav>
  );
}
