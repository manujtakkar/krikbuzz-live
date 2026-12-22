import { useEffect, useState } from "react";
import { getAlertState, turnAlertsOff, turnAlertsOn, type AlertState } from "../lib/push";

/** Shown only when the server has push keys and the browser supports push. Asks only after a tap. */
export function WicketAlerts() {
  const [state, setState] = useState<AlertState>("unavailable");
  useEffect(() => {
    void getAlertState().then(setState);
  }, []);
  if (state === "unavailable") return null;
  const isOn = state === "on";
  return (
    <button
      aria-pressed={isOn}
      disabled={state === "blocked"}
      title={state === "blocked" ? "Notifications are blocked in your browser settings" : undefined}
      className="min-h-9 rounded px-2 text-sm font-medium underline-offset-4 hover:underline disabled:text-dust"
      onClick={() => void (isOn ? turnAlertsOff() : turnAlertsOn()).then(setState)}
    >
      {/* Short on phones, so the header still fits next to "Reconnecting". */}
      <span className="max-sm:sr-only">Wicket alerts</span>
      <span aria-hidden="true" className="sm:hidden">
        Alerts
      </span>
      {isOn && " on"}
    </button>
  );
}
