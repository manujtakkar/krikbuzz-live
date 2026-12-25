import { Logo } from "./Logo";
import { describeRecord, MATCHES, pathOf } from "@krikbuzz/shared";

/** For an address that belongs to no match, such as a link with a letter missing. */
export function NoSuchMatch() {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <p className="loud text-xl">
        <Logo />
      </p>
      <h1 className="loud mt-6 text-4xl leading-none">There is no match at this address</h1>
      <p className="mt-2 text-lg text-dust">You can watch one of these:</p>
      <ul className="mt-4 grid gap-2">
        {MATCHES.map(({ id, title, record }) => (
          <li key={id}>
            <a href={pathOf(id)} className="block rounded-md bg-board px-4 py-3 hover:bg-board-dark">
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-dust">
                {record ? `Replay, ${describeRecord(record)}` : "Simulated match, live"}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
