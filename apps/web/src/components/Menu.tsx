import { useRef } from "react";
import { CAMERAS, cameraStore, canDraw3d, chooseCamera, type Camera } from "../lib/camera";
import { MATCH } from "../lib/currentMatch";
import { LESS_MOTION, useMedia } from "../lib/media";
import { loginPrompt, saveSession, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { EffectsSwitch } from "./EffectsSwitch";
import { Icon } from "./TheatreControls";
import { WicketAlerts } from "./WicketAlerts";

const LINKS = [
  {
    href: `/what-if${MATCH.record ? `/${MATCH.id}` : ""}`,
    name: "What if?",
    icon: "M4 10h5M9 10l6-5.500M9 10l6 5.500M12 4.500h3v3M12 15.500h3v-3",
  },
  { href: `/highlights/${MATCH.id}`, name: "Highlights", icon: "M4 4.500h12v11H4zM8.500 7.500v5l4-2.500z" },
  {
    href: "/room",
    name: "Play with friends",
    icon: "M7 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M2.500 16c.3-2.700 2-4 4.500-4s4.200 1.300 4.500 4M13 6a2.200 2.200 0 1 1 0 4.500M14 12.200c2 .200 3.200 1.500 3.500 3.800",
  },
  { href: "/matches", name: "Real matches", icon: "M3.500 5h13v11h-13zM3.500 8.500h13M7 3v3.500M13 3v3.500" },
  { href: "/stats", name: "Stats and rankings", icon: "M4.500 16.500v-5M10 16.500v-13M15.500 16.500v-8" },
  {
    href: "/search",
    name: "Find a player",
    icon: "M9 3.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11M13 13l4 4",
  },
  { href: "/proof", name: "Test it yourself", icon: "M4 10.500l4 4 8-9" },
];
const ROW = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left font-medium hover:bg-board";

/** Everything that a fan needs once, so that the match itself has the screen. */
export function Menu() {
  const session = useStore(sessionStore);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => panel.current?.hidePopover();
  return (
    <>
      <button
        popoverTarget="menu"
        aria-label="Menu"
        className="grid size-10 place-content-center rounded-full hover:bg-board"
      >
        <Icon path="M3.500 6h13M3.500 10h13M3.500 14h13" />
      </button>
      <div
        ref={panel}
        id="menu"
        popover="auto"
        role="group"
        aria-label="Menu"
        className="fixed inset-auto top-14 right-3 m-0 w-64 rounded-2xl bg-board-dark p-2 text-chalk shadow-2xl ring-1 ring-line lg:top-20 lg:right-8"
      >
        <ul>
          {LINKS.map(({ href, name, icon }) => (
            <li key={href}>
              <a href={href} className={ROW}>
                <Icon path={icon} className="size-5 text-dust" />
                {name}
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t border-line/50 pt-1">
          <CameraChoice />
          <div className="px-3">
            <EffectsSwitch />
          </div>
          <WicketAlerts className={ROW} />
          {session ? (
            <button
              className={ROW}
              onClick={() => {
                close();
                saveSession(null);
              }}
            >
              Log out<span className="text-sm text-dust">{session.user.name}</span>
            </button>
          ) : (
            <button
              className={ROW}
              onClick={() => {
                close();
                loginPrompt.set("Predict overs, chat and ask questions.");
              }}
            >
              Log in
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** From where to watch. Devices that cannot draw the stadium in 3D do not offer it. */
function CameraChoice() {
  const camera = useStore(cameraStore);
  const wantsLessMotion = useMedia(LESS_MOTION);
  if (!useStore(canDraw3d) || wantsLessMotion) return null;
  return (
    <label className={`${ROW} justify-between`}>
      Camera
      <select
        value={camera}
        onChange={(event) => chooseCamera(event.target.value as Camera)}
        className="min-h-9 rounded-full bg-board px-3 text-base font-semibold"
      >
        {CAMERAS.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
