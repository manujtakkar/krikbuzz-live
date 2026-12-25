import { useState } from "react";
import { api } from "../lib/api";
import { saveSession, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { FormError, useRequestError } from "./Notice";

/** The name that this fan got on the first tap, and a way to choose a better one. */
export function YourName() {
  const session = useStore(sessionStore);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();
  if (!session) return null;

  async function rename() {
    const name = document.querySelector<HTMLInputElement>("#your-name")!.value.trim();
    if (!name) return;
    setIsBusy(true);
    error.clear();
    try {
      saveSession({ ...session!, user: (await api.rename(name)).user });
      setIsOpen(false);
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  if (!isOpen) {
    return (
      <p className="flex min-h-11 items-center gap-2 text-sm text-dust">
        You are <span className="font-semibold text-chalk">{session.user.name}</span>
        <button
          type="button"
          className="min-h-11 px-1 font-medium underline underline-offset-4"
          onClick={() => setIsOpen(true)}
        >
          Change name
        </button>
      </p>
    );
  }
  // No form of its own, because in the chat it is inside one.
  return (
    <div className="py-2">
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Your name</span>
          <input
            id="your-name"
            className="field"
            defaultValue={session.user.name}
            maxLength={20}
            autoComplete="nickname"
            autoFocus
            onKeyDown={(event) => {
              if (event.key === "Escape") setIsOpen(false);
              if (event.key !== "Enter") return;
              event.preventDefault();
              void rename();
            }}
          />
        </label>
        <button type="button" className="btn btn-quiet" disabled={isBusy} onClick={() => void rename()}>
          Save name
        </button>
      </div>
      <FormError message={error.text} />
    </div>
  );
}
