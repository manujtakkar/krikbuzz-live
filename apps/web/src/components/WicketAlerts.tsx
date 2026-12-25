import { useEffect, useRef, useState } from "react";
import { getAlertState, turnAlertsOff, turnAlertsOn, type AlertState } from "../lib/push";

/** Shown only when the server has push keys and the browser supports push. Asks only after a tap. */
export function WicketAlerts({ className }: { className: string }) {
  const [state, setState] = useState<AlertState>("unavailable");
  /** The browser can take several seconds to sign up with its push service. */
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    void getAlertState().then(setState);
  }, []);
  if (state === "unavailable") return null;
  if (state === "install first") return <InstallFirst className={className} />;
  const isOn = state === "on";

  async function toggle() {
    if (isBusy) return;
    setIsBusy(true);
    setState(await (isOn ? turnAlertsOff() : turnAlertsOn()));
    setIsBusy(false);
  }
  return (
    <button
      aria-pressed={isOn}
      aria-busy={isBusy}
      disabled={state === "blocked"}
      title={state === "blocked" ? "Notifications are blocked in your browser settings" : undefined}
      className={`${className} justify-between disabled:text-dust`}
      onClick={() => void toggle()}
    >
      Wicket alerts
      <span aria-hidden="true" className={isOn ? "font-semibold text-lamp" : "text-dust"}>
        {isBusy ? "…" : isOn ? "On" : "Off"}
      </span>
    </button>
  );
}

/** For an iPhone. Without this, its owner would look for the button in vain. */
function InstallFirst({ className }: { className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button aria-haspopup="dialog" className={className} onClick={() => dialog.current?.showModal()}>
        Wicket alerts
      </button>
      <dialog ref={dialog} aria-labelledby="install-title" className="dialog">
        <h2 id="install-title" className="text-2xl">
          Wicket alerts on an iPhone
        </h2>
        <p className="mt-1 text-dust">Apple allows alerts only for apps on the Home Screen.</p>
        <ol className="my-4 grid list-decimal gap-2 pl-5">
          <li>Open the Share menu of your browser.</li>
          <li>Choose “Add to Home Screen”.</li>
          <li>Open Krikbuzz from the Home Screen and turn on Wicket alerts in the menu.</li>
        </ol>
        <form method="dialog">
          <button className="btn w-full">Close</button>
        </form>
      </dialog>
    </>
  );
}
