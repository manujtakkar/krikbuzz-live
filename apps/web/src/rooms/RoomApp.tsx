import { Logo } from "../components/Logo";
import { lazy, Suspense, useState } from "react";
import { pathOf } from "@krikbuzz/shared";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { roomAt, saveRoom } from "../lib/room";
import { saveSession, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { useRoom } from "./useRoom";

const RoomScreen = lazy(() => import("./RoomScreen"));

/** Friends in one room, who predict against each other. Only a name is needed. */
export default function RoomApp() {
  const { code, isScreen } = roomAt(location.pathname)!;
  if (code && isScreen) {
    return (
      <Suspense>
        <RoomScreen code={code} />
      </Suspense>
    );
  }
  return (
    <main className="mx-auto grid max-w-md gap-6 px-4 py-8">
      <a href="/" className="loud text-xl">
        <Logo />
      </a>
      {code ? <Join code={code} /> : <Open />}
    </main>
  );
}

const STEPS = [
  ["Open a room", "On a laptop, a TV or a projector"],
  ["Friends scan the code", "They only type a name"],
  ["Predict each over", "The ranking moves after every over"],
];

function Open() {
  const error = useRequestError();
  const [isBusy, setIsBusy] = useState(false);
  async function open() {
    setIsBusy(true);
    error.clear();
    try {
      const { room } = await api.createRoom();
      location.assign(`/room/${room.code}/screen`);
    } catch (problem) {
      error.show(problem);
      setIsBusy(false);
    }
  }
  return (
    <>
      <div>
        <h1 className="loud text-4xl leading-none">Play with friends</h1>
        <p className="mt-3 text-lg text-dust">
          Everyone predicts the next over on their own phone. The big screen shows who is winning.
        </p>
      </div>
      <ol className="grid gap-2">
        {STEPS.map(([title, text], n) => (
          <li key={title} className="flex items-center gap-4 rounded-2xl bg-pitch p-4">
            <span aria-hidden="true" className="loud w-6 text-center text-3xl leading-none text-lamp">
              {n + 1}
            </span>
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-dust">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <div>
        <button
          className="btn w-full text-lg"
          disabled={isBusy || error.isWaiting}
          onClick={() => void open()}
        >
          Open a room on this screen
        </button>
        <FormError message={error.text} />
      </div>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code")).trim().toUpperCase();
          location.assign(`/room/${encodeURIComponent(code)}`);
        }}
      >
        <label className="grid gap-1 font-medium">
          Or join with a code
          <input
            className="field text-center font-board text-2xl! font-extrabold tracking-[0.3em] uppercase"
            name="code"
            required
            maxLength={5}
            pattern="[A-Za-z0-9]{5}"
            title="Five letters and numbers"
            placeholder="ABC12"
            autoComplete="off"
            autoCapitalize="characters"
          />
        </label>
        <button className="btn btn-quiet">Join</button>
      </form>
    </>
  );
}

function Join({ code }: { code: string }) {
  const session = useStore(sessionStore);
  const { room, error: problem } = useRoom(code, 10_000);
  const error = useRequestError();
  const [isBusy, setIsBusy] = useState(false);

  async function join(name?: string) {
    setIsBusy(true);
    error.clear();
    try {
      const answer = await api.joinRoom(code, name);
      if (answer.session) saveSession(answer.session);
      saveRoom(answer.room);
      location.assign(`${pathOf(answer.room.matchId)}?tab=Predict`);
    } catch (reason) {
      error.show(reason);
      setIsBusy(false);
    }
  }

  if (!room && problem) {
    return (
      <div role="alert" className="grid justify-items-start gap-3">
        <h1 className="loud text-4xl leading-none">
          {problem.status === 404 ? `There is no room ${code}` : "The room could not be loaded"}
        </h1>
        <p className="text-lg text-dust">{problem.message}</p>
        <a href="/room" className="btn grid place-content-center">
          Type the code again
        </a>
      </div>
    );
  }
  const count = room?.ranking.length ?? 0;
  return (
    <>
      <div>
        <h1 className="loud text-4xl leading-none">Room {code}</h1>
        <p className="mt-3 text-lg text-dust" role="status">
          {!room
            ? "Looking for the room…"
            : count === 0
              ? "You are the first one here."
              : `${count} playing.`}
        </p>
      </div>
      {session ? (
        <div className="grid gap-2">
          <button className="btn text-lg" disabled={isBusy || !room} onClick={() => void join()}>
            Play as {session.user.name}
          </button>
          <button className="btn btn-quiet" disabled={isBusy} onClick={() => saveSession(null)}>
            Use another name
          </button>
          <FormError message={error.text} />
        </div>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void join(String(new FormData(event.currentTarget).get("name")));
          }}
        >
          <label className="grid gap-1 font-medium">
            Your name
            <input className="field" name="name" autoComplete="nickname" required maxLength={20} autoFocus />
          </label>
          <button className="btn text-lg" disabled={isBusy || error.isWaiting || !room}>
            Start playing
          </button>
          <FormError message={error.text} />
          <p className="text-sm text-dust">No account needed. Everyone in the room sees this name.</p>
        </form>
      )}
      <a href={`/room/${code}/screen`} className="text-center text-sm text-dust underline underline-offset-4">
        Show this room on a big screen
      </a>
    </>
  );
}
