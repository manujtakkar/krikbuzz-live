import { useEffect, useRef } from "react";
import { effects } from "../effects/manager";
import { effectsSetting } from "../effects/setting";
import { useStore } from "../lib/store";

/** The one canvas for all effects. It lies over the page, lets every tap through, and screen readers skip it. */
export function EffectsLayer({ isSmall }: { isSmall: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const isOn = useStore(effectsSetting);
  useEffect(() => (isOn ? effects.start(canvas.current!) : undefined), [isOn]);
  useEffect(() => effects.setSmall(isSmall), [isSmall]);
  return (
    <canvas
      ref={canvas}
      hidden
      aria-hidden="true"
      data-testid="effects"
      className="pointer-events-none fixed inset-0 z-20 size-full"
    />
  );
}
