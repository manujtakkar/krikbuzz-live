import { useEffect, useRef, useState } from "react";
import { getAlertState, turnAlertsOff, turnAlertsOn, type AlertState } from "../lib/push";

/** Shown only when the server has push keys and the browser supports push. Asks only after a tap. */
export function WicketAlerts() {
  const [state, setState] = useState<AlertState>("unavailable");
  /** The browser can take several seconds to sign up with its push service. */
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    void getAlertState().then(setState);
  }, []);
  if (state === "unavailable") return null;
  if (state === "install first") return <InstallFirst />;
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
      className={BUTTON}
      onClick={() => void toggle()}
    >
      <Name />
      {isBusy ? "…" : isOn && " on"}
    </button>
  );
}

const BUTTON =
  "min-h-9 rounded px-2 text-sm max-[359px]:px-1.5 max-[359px]:text-xs font-medium underline-offset-4 hover:underline disabled:text-dust";

/** Short on phones, so the header still fits next to "Reconnecting". */
function Name() {
  return (
    <>
      <span className="max-sm:sr-only">Wicket alerts</span>
      <span aria-hidden="true" className="sm:hidden">
        Alerts
      </span>
    </>
  );
}

/** For an iPhone. Without this, its owner would look for the button in vain. */
function InstallFirst() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button aria-haspopup="dialog" className={BUTTON} onClick={() => dialog.current?.showModal()}>
        <Name />
      </button>
      <dialog ref={dialog} aria-labelledby="install-title" className="dialog">
        <h2 id="install-title" className="text-2xl">
          Wicket alerts on an iPhone
        </h2>
        <p className="mt-1 text-dust">Apple allows alerts only for apps on the Home Screen.</p>
        <ol className="my-4 grid list-decimal gap-2 pl-5">
          <li>Open the Share menu of your browser.</li>
          <li>Choose “Add to Home Screen”.</li>
          <li>Open Krikbuzz from the Home Screen and tap Alerts.</li>
        </ol>
        <form method="dialog">
          <button className="btn w-full">Close</button>
        </form>
      </dialog>
    </>
  );
}
