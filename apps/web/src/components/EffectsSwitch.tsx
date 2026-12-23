import { chooseEffects, effectsSetting } from "../effects/setting";
import { useStore } from "../lib/store";

/** One switch for everything that moves over the page. */
export function EffectsSwitch() {
  const isOn = useStore(effectsSetting);
  return (
    <button
      role="switch"
      aria-checked={isOn}
      onClick={() => chooseEffects(!isOn)}
      className="inline-flex min-h-9 items-center gap-2 text-sm font-medium whitespace-nowrap text-chalk sideways:min-h-7"
    >
      Match effects
      <span aria-hidden="true" className={`flex w-9 rounded-full p-0.5 ${isOn ? "bg-lamp" : "bg-line"}`}>
        <span
          className={`size-4 rounded-full transition-transform ${isOn ? "translate-x-4 bg-night" : "bg-chalk"}`}
        />
      </span>
    </button>
  );
}
