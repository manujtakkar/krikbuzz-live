import { useEffect } from "react";
import { effectsSetting } from "../effects/setting";
import { LESS_MOTION } from "../lib/media";
import { useStore } from "../lib/store";

/** With a mouse, the cursor is a bat that swings at every click. The switch "Match effects" turns it off. */
export function BatCursor() {
  const isOn = useStore(effectsSetting);
  useEffect(() => {
    if (!isOn) return;
    const root = document.documentElement;
    root.dataset.bat = "";
    const swing = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== "mouse" || window.matchMedia(LESS_MOTION).matches) return;
      const bat = new Image(48, 48);
      bat.src = "/bat@2x.png";
      bat.alt = "";
      bat.className = "bat-swing";
      bat.style.left = `${clientX - 5}px`;
      bat.style.top = `${clientY - 5}px`;
      bat.onanimationend = () => bat.remove();
      document.body.append(bat);
    };
    window.addEventListener("pointerdown", swing);
    return () => {
      delete root.dataset.bat;
      window.removeEventListener("pointerdown", swing);
    };
  }, [isOn]);
  return null;
}
