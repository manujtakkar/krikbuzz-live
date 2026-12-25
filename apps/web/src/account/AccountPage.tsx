import { useEffect, useState } from "react";
import { Logo } from "../components/Logo";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { isGuest, saveSession, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

/**
 * Sign-up, login and roles, for the admin and for whoever wants to test them. No fan needs this page, and the
 * app never sends anybody here.
 */
export default function AccountPage() {
  const session = useStore(sessionStore);
  useEffect(() => {
    document.title = "Accounts | Krikbuzz Live";
  }, []);
  return (
    <div className="mx-auto grid max-w-lg gap-6 px-4 pb-12">
      <header className="flex items-center justify-between gap-3 py-3">
        <p className="loud text-xl">
          <Logo />
        </p>
        <a href="/" className="btn btn-quiet shrink-0 whitespace-nowrap">
          Back<span className="max-sm:sr-only"> to the match</span>
        </a>
      </header>
      <main className="grid gap-6">
        <div>
          <h1 className="loud text-4xl leading-none">Accounts</h1>
          <p className="mt-3 text-lg text-dust">
            You do not need this to predict, chat or ask. It is for the admin, and for testing sign-up and
            roles.
          </p>
        </div>
        {session && !isGuest(session) ? (
          <section className="grid justify-items-start gap-3 rounded-2xl bg-pitch p-4">
            <p role="status">
              Logged in as <strong>{session.user.name}</strong>, with the role{" "}
              <strong>{session.user.role}</strong>.
            </p>
            {session.user.role === "admin" && (
              <p className="text-dust">The buttons that bowl a ball are on the Live tab of the match.</p>
            )}
            <button className="btn btn-quiet" onClick={() => saveSession(null)}>
              Log out
            </button>
          </section>
        ) : (
          <AccountForm />
        )}
      </main>
    </div>
  );
}

function AccountForm() {
  const [mode, setMode] = useState<"signup" | "login">("login");
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();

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
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  const isSignup = mode === "signup";
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3">
      <h2 className="text-2xl">{isSignup ? "Create an account" : "Log in"}</h2>
      {isSignup && (
        <label className="grid gap-1 text-sm font-medium">
          Name
          <input className="field" name="name" autoComplete="nickname" required maxLength={80} />
        </label>
      )}
      <label className="grid gap-1 text-sm font-medium">
        Email
        <input className="field" name="email" type="email" autoComplete="email" required />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        {isSignup ? "Password (at least 6 characters)" : "Password"}
        <input
          className="field"
          name="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          required
          minLength={isSignup ? 6 : 1}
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
      </div>
    </form>
  );
}
