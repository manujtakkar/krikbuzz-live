import { useState } from "react";
import {
  describeDismissal,
  formatOvers,
  getPlayer,
  getTeam,
  runRate,
  strikeRate,
  totalExtras,
  type InningsState,
} from "@krikbuzz/shared";
import { NoMatchYet, Notice } from "../components/Notice";
import { SummaryCard } from "../components/SummaryCard";
import { WagonWheel } from "../components/WagonWheel";
import { Worm } from "../components/Worm";
import { MATCH } from "../lib/currentMatch";
import { partnerships, teamColor } from "../lib/match";
import type { FeedView } from "../lib/matchFeed";

export function ScorecardTab({ view }: { view: FeedView }) {
  const { snapshot, summaries } = view.feed;
  const [chosen, setChosen] = useState<number | null>(null);
  if (!snapshot) return <NoMatchYet status={view.status} what="scorecard" />;

  const { innings: all, currentInnings } = snapshot.state;
  // Follow the live innings until the reader picks one.
  const innings = all[(chosen ?? currentInnings) - 1] ?? all[0]!;
  const summary = summaries.find((each) => each.round === snapshot.round && each.innings === innings.number);

  return (
    <div className="grid gap-5">
      <div role="group" aria-label="Innings" className="flex gap-2">
        {all.map((each) => (
          <button
            key={each.number}
            aria-pressed={each === innings}
            onClick={() => setChosen(each.number)}
            className="numeric min-h-11 flex-1 rounded-2xl bg-pitch px-2 text-left text-sm ring-1 ring-line aria-pressed:bg-board aria-pressed:ring-lamp"
          >
            <span className="block font-semibold">{getTeam(each.battingTeamId).code}</span>
            {each.runs}/{each.wickets} ({formatOvers(each.legalBalls)})
          </button>
        ))}
      </div>
      {summary && <SummaryCard key={innings.number} summary={summary} round={snapshot.round} />}
      <Batting innings={innings} />
      <Worm all={all} />
      <Bowling innings={innings} />
      {/* The public record of a real match does not say where the balls went. */}
      {!MATCH.record && (
        <WagonWheel
          key={`${snapshot.round}-${innings.number}`}
          round={snapshot.round}
          innings={innings}
          liveBalls={view.feed.balls}
        />
      )}
      <Partnerships innings={innings} />
      <FallOfWickets innings={innings} />
    </div>
  );
}

const cell = "px-1.5 py-2 text-right";
const heading = "px-1.5 py-1 text-right font-medium";

function Batting({ innings }: { innings: InningsState }) {
  const { wides, noBalls, byes, legByes } = innings.extras;
  const batted = innings.batters.filter((card) => card.status !== "yet_to_bat");
  const waiting = innings.batters.filter((card) => card.status === "yet_to_bat");
  return (
    <section>
      <h2 className="mb-1 text-2xl">{getTeam(innings.battingTeamId).name} batting</h2>
      <table className="numeric w-full text-sm">
        <thead className="text-dust">
          <tr>
            <th scope="col" className="py-1 text-left font-medium">
              Batter
            </th>
            {[
              ["R", "Runs"],
              ["B", "Balls"],
              ["4s", "Fours"],
              ["6s", "Sixes"],
              ["SR", "Strike rate"],
            ].map(([short, full]) => (
              <th key={short} scope="col" className={heading}>
                <abbr title={full} className="no-underline">
                  {short}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {batted.map((card) => (
            <tr key={card.playerId} className="border-t border-line/60">
              <th scope="row" className="py-2 text-left font-normal">
                <span className="block text-base font-medium">{getPlayer(card.playerId).name}</span>
                <span className={card.status === "batting" ? "text-lamp" : "text-dust"}>
                  {describeDismissal(card)}
                </span>
              </th>
              <td className={`${cell} text-base font-semibold`}>{card.runs}</td>
              <td className={cell}>{card.balls}</td>
              <td className={cell}>{card.fours}</td>
              <td className={cell}>{card.sixes}</td>
              <td className={cell}>{strikeRate(card.runs, card.balls).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="numeric border-t border-line/60 py-2 text-sm">
        <b className="font-semibold">Extras {totalExtras(innings)}</b>{" "}
        <span className="text-dust">
          (wd {wides}, nb {noBalls}, b {byes}, lb {legByes})
        </span>
      </p>
      {waiting.length > 0 && (
        <p className="border-t border-line/60 py-2 text-sm text-dust">
          {innings.complete ? "Did not bat" : "Yet to bat"}:{" "}
          {waiting.map((card) => getPlayer(card.playerId).name).join(", ")}
        </p>
      )}
    </section>
  );
}

function Bowling({ innings }: { innings: InningsState }) {
  return (
    <section>
      <h2 className="mb-1 text-2xl">{getTeam(innings.bowlingTeamId).name} bowling</h2>
      {innings.bowlers.length === 0 ? (
        <Notice>No ball bowled yet.</Notice>
      ) : (
        <table className="numeric w-full text-sm">
          <thead className="text-dust">
            <tr>
              <th scope="col" className="py-1 text-left font-medium">
                Bowler
              </th>
              {[
                ["O", "Overs"],
                ["M", "Maidens"],
                ["R", "Runs"],
                ["W", "Wickets"],
                ["Econ", "Runs per over"],
              ].map(([short, full]) => (
                <th key={short} scope="col" className={heading}>
                  <abbr title={full} className="no-underline">
                    {short}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {innings.bowlers.map((card) => (
              <tr key={card.playerId} className="border-t border-line/60">
                <th scope="row" className="py-2 text-left text-base font-medium">
                  {getPlayer(card.playerId).name}
                </th>
                <td className={cell}>{formatOvers(card.legalBalls)}</td>
                <td className={cell}>{card.maidens}</td>
                <td className={cell}>{card.runs}</td>
                <td className={`${cell} text-base font-semibold`}>{card.wickets}</td>
                <td className={cell}>{runRate(card.runs, card.legalBalls).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Who scored together, and how much. The longest bar is the best of the innings. */
function Partnerships({ innings }: { innings: InningsState }) {
  const all = partnerships(innings);
  const best = Math.max(1, ...all.map(({ runs }) => runs));
  if (all.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 text-2xl">Partnerships</h2>
      <ol className="numeric grid gap-2.5 text-sm">
        {all.map(({ wicket, pair, runs, balls, isUnbroken }) => (
          <li key={wicket}>
            <p className="flex justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {pair.map((id) => getPlayer(id).shortName).join(" and ")}
                {isUnbroken && <span className="text-lamp"> together now</span>}
              </span>
              <span className="shrink-0">
                <b className="font-semibold">{runs}</b> <span className="text-dust">({balls})</span>
              </span>
            </p>
            <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-pitch">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(runs / best) * 100}%`, background: teamColor(innings.battingTeamId) }}
              />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FallOfWickets({ innings }: { innings: InningsState }) {
  if (innings.fallOfWickets.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 text-2xl">Fall of wickets</h2>
      <p className="numeric text-sm text-dust">
        {innings.fallOfWickets
          .map(
            ({ wicket, runs, legalBalls, playerId }) =>
              `${runs}/${wicket} (${getPlayer(playerId).shortName}, ${formatOvers(legalBalls)})`,
          )
          .join(", ")}
      </p>
    </section>
  );
}
