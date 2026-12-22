import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { loginPrompt, saveSession } from "../lib/session";
import { useStore } from "../lib/store";
import { FormError, useRequestError } from "./Notice";

/** Opened only when a fan tries to do something that needs an account. */
export function LoginDialog() {
  const reason = useStore(loginPrompt);
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();

  useEffect(() => {
    // The browser's own dialog traps focus, closes on Escape and returns focus afterwards.
    if (reason && !dialog.current?.open) dialog.current?.showModal();
    if (!reason) dialog.current?.close();
  }, [reason]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setIsBusy(true);
    error.clear();
    try {
      const account = { email: text("email"), password: text("password") };
      saveSession(
        mode === "signup" ? await api.signup({ ...account, name: text("name") }) : await api.login(account),
      );
      loginPrompt.set(null);
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  const isSignup = mode === "signup";
  return (
    <dialog
      ref={dialog}
      aria-labelledby="login-title"
      onClose={() => {
        loginPrompt.set(null);
        error.clear();
      }}
      className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-lg bg-board-dark p-5 text-chalk backdrop:bg-night/80"
    >
      <form onSubmit={(event) => void submit(event)} className="grid gap-3">
        <h2 id="login-title" className="text-2xl">
          {isSignup ? "Create an account" : "Log in"}
        </h2>
        <p className="text-dust">{reason}</p>
        {isSignup && (
          <label className="grid gap-1 text-sm font-medium">
            Name
            <input className="field" name="name" autoComplete="nickname" required maxLength={40} />
          </label>
        )}
        <label className="grid gap-1 text-sm font-medium">
          Email
          <input className="field" name="email" type="email" autoComplete="email" required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {isSignup ? "Password (at least 8 characters)" : "Password"}
          <input
            className="field"
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            minLength={isSignup ? 8 : 1}
          />
        </label>
        <FormError message={error.text} />
        <button className="btn" disabled={isBusy || error.isWaiting}>
          {isSignup ? "Create account" : "Log in"}
        </button>
        <div className="flex justify-between text-sm">
          <button
            type="button"
            className="min-h-11 font-medium text-lamp underline underline-offset-4"
            onClick={() => {
              setMode(isSignup ? "login" : "signup");
              error.clear();
            }}
          >
            {isSignup ? "I already have an account" : "Create an account instead"}
          </button>
          <button type="button" className="min-h-11 px-2 text-dust" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
      </form>
    </dialog>
  );
}
