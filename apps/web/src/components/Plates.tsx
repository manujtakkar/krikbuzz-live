import { useState } from "react";

/**
 * A number on plates, as on the old boards at the ground. Where a digit changes, the lower half of its
 * plate lifts up and folds over the upper half, with the new digit on its back.
 */
export function Plates({ value }: { value: string }) {
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-[0.05em]">
      {[...value].map((sign, index) => {
        // Counted from the right, so the ones stay the same plate when 99 becomes 100.
        const place = value.length - index;
        return /\d/.test(sign) ? (
          <Plate key={place} digit={sign} place={place} />
        ) : (
          <span key={`sign-${place}`}>{sign}</span>
        );
      })}
    </span>
  );
}

function Plate({ digit, place }: { digit: string; place: number }) {
  // A new plate starts blank, so the first number folds in too.
  const [{ now, before, turns }, setTurn] = useState({ now: digit, before: "", turns: 0 });
  if (digit !== now) setTurn({ now: digit, before: now, turns: turns + 1 });
  return (
    <span className="plate">
      <Half side="upper" digit={before} />
      <Half side="lower" digit={now} />
      {/* A new key starts the fold again. */}
      <span key={turns} className="plate-leaf" style={{ animationDelay: `${(place - 1) * 70}ms` }}>
        <Half side="lower" digit={before} />
        <Half side="upper" digit={now} />
      </span>
    </span>
  );
}

const Half = ({ side, digit }: { side: "upper" | "lower"; digit: string }) => (
  <span className={`plate-half plate-${side}`}>
    <span>{digit}</span>
  </span>
);
