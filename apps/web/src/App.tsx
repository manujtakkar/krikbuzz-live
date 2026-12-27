import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { currentInnings, formatOvers, getTeam, type BallMessage, type StateMessage } from "@krikbuzz/shared";
import { Announcer } from "./components/Announcer";
import { BatCursor } from "./components/BatCursor";
import { EffectsLayer } from "./components/EffectsLayer";
import { Header } from "./components/Header";
import { effects } from "./effects/manager";
import { Scoreboard } from "./components/Scoreboard";
import { Stadium } from "./components/Stadium";
import { matchFeed } from "./lib/matchFeed";
import { HELD_UPRIGHT, TWO_COLUMNS, useMedia } from "./lib/media";
import { myPredictions } from "./lib/predictions";
import { replay } from "./lib/replay";
import { useSettled } from "./lib/settled";
import { useStore } from "./lib/store";
import { theatreStore } from "./lib/theatre";
import { tourStore } from "./lib/tour";
import { AskTab } from "./tabs/AskTab";
import { ChatTab } from "./tabs/ChatTab";
import { LiveTab } from "./tabs/LiveTab";
import { PlayersTab } from "./tabs/PlayersTab";
import { PredictTab } from "./tabs/PredictTab";
import { ScorecardTab } from "./tabs/ScorecardTab";

// Most fans see it once, so its code is loaded only then.
const Tour = lazy(() => import("./tour/Tour"));

const TABS = ["Live", "Predict", "Chat", "Scorecard", "Players", "Ask"] as const;
export type Tab = (typeof TABS)[number];
/** Here fans read, type and choose, so the match effects stay small. */
const QUIET_TABS: readonly Tab[] = ["Predict", "Chat", "Ask"];

const ICONS: Record<Tab, string> = {
  Live: "M10 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M5.2 5.2a6.8 6.8 0 0 0 0 9.6M14.8 5.2a6.8 6.8 0 0 1 0 9.6",
  Predict: "M10 3a7 7 0 1 0 7 7M10 6.8A3.2 3.2 0 1 0 13.2 10M10 10l6.5-6.5",
  Chat: "M3.5 4.5h13v9h-7L6 16.5v-3H3.5z",
  Scorecard: "M4 3.5h12v13H4zM7 7.5h6M7 10.5h6M7 13.5h3.5",
  Players: "M10 3.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6M4 17c.4-3.6 2.8-5.4 6-5.4s5.6 1.8 6 5.4",
  Ask: "M7.2 7.4a2.8 2.8 0 1 1 4 2.5c-.8.4-1.2.9-1.2 1.8M10 14.8v.1M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4",
};

/** A link can open a tab, such as /?tab=Predict. Fans who join a room arrive there. */
const tabInAddress = (): Tab =>
  TABS.find((tab) => tab === new URLSearchParams(location.search).get("tab")) ?? "Live";

export function App() {
  const view = useStore(matchFeed);
  const [tab, setTab] = useState<Tab>(tabInAddress);
  const scroller = useRef<HTMLDivElement>(null);
  const hasTwoColumns = useMedia(TWO_COLUMNS);
  useEffect(() => matchFeed.start(), []);
  useEffect(() => myPredictions.start(), []);

  const theatre = useStore(theatreStore);
  const isHeldUpright = useMedia(HELD_UPRIGHT);
  const isTourOpen = useStore(tourStore);
  const hidesEffects = isTourOpen || (theatre !== null && (isHeldUpright || theatre.mode === "vr"));
  useEffect(() => effects.setMuted(hidesEffects), [hidesEffects]);

  // The badge on the Chat tab counts what was written since the fan last looked at the chat.
  const { chat } = view.feed;
  const newestChat = chat.at(-1)?.id ?? 0;
  const [seenChat, setSeenChat] = useState(0);
  if (tab === "Chat" && seenChat !== newestChat) setSeenChat(newestChat);
  const unread = tab === "Chat" ? 0 : chat.filter((message) => message.id > seenChat).length;

  // Predictions close at once, so the Predict tab does not wait. Everything that shows the score does.
  const settled = useSettled(view, hasTwoColumns || tab === "Live");
  useScoreInTitle(settled.feed.snapshot);

  function open(next: Tab) {
    setTab(next);
    scroller.current?.scrollTo({ top: 0 });
  }

  function replayFromChat(ball: BallMessage) {
    replay(ball);
    // On a phone the ground is on the Live tab.
    if (!hasTwoColumns) open("Live");
  }

  return (
    // Cut off at the sides, so the page does not get wider when the scoreboard shakes.
    <div className="isolate flex h-dvh flex-col overflow-x-clip sideways:pb-[env(safe-area-inset-bottom)] lg:px-5">
      <Header view={settled} />
      <div className="flex min-h-0 flex-1 flex-col sideways:grid sideways:grid-cols-2 sideways:grid-rows-[auto_auto_minmax(0,1fr)] lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-5 lg:pb-5">
        {/* On a phone held sideways this box is not there: the scoreboard lies across the top of both columns. */}
        <div className="sideways:contents lg:row-span-2 lg:flex lg:min-h-0 lg:flex-col lg:gap-3">
          <Scoreboard view={settled} />
          {hasTwoColumns && (
            <Stadium
              view={view}
              snapshot={settled.feed.snapshot}
              className="flex min-h-0 flex-1 flex-col sideways:row-span-2"
            />
          )}
        </div>
        {/* Below the content on phones, within reach of a thumb. Above it on wide screens. */}
        <TabBar current={tab} unread={unread} onChange={open} />
        <main className="flex min-h-0 flex-1 flex-col bg-night lg:rounded-b-2xl">
          {/* `relative` keeps text for screen readers inside. Without it the page itself could scroll. */}
          <div
            ref={scroller}
            data-scroller
            id="panel"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 lg:px-5 lg:pb-6"
          >
            {tab === "Live" && <LiveTab view={settled} live={view} />}
            {tab === "Predict" && <PredictTab view={view} />}
            {tab === "Chat" && <ChatTab view={settled} onReplay={replayFromChat} />}
            {tab === "Scorecard" && <ScorecardTab view={settled} />}
            {tab === "Players" && <PlayersTab view={settled} />}
            {tab === "Ask" && <AskTab view={view} />}
          </div>
        </main>
      </div>
      <EffectsLayer isSmall={theatre === null && QUIET_TABS.includes(tab)} />
      <Announcer feed={view.feed} />
      <BatCursor />
      {isTourOpen && (
        <Suspense>
          <Tour onOpenTab={open} />
        </Suspense>
      )}
    </div>
  );
}

/** The score in the browser's tab, for a fan who is reading something else. */
function useScoreInTitle(snapshot: StateMessage | null) {
  const innings = snapshot && currentInnings(snapshot.state);
  const score =
    innings &&
    `${getTeam(innings.battingTeamId).code} ${innings.runs}/${innings.wickets} (${formatOvers(innings.legalBalls)})`;
  useEffect(() => {
    document.title = score ? `${score} | Krikbuzz Live` : "Krikbuzz Live";
  }, [score]);
}

function TabBar(props: { current: Tab; unread: number; onChange(tab: Tab): void }) {
  const { current, unread, onChange } = props;
  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = TABS[(TABS.indexOf(current) + step + TABS.length) % TABS.length]!;
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  }
  return (
    // The landmark lets people with a screen reader jump here. For the layout it is not there.
    <nav aria-label="Match centre" className="contents">
      <div
        role="tablist"
        aria-label="Match centre"
        onKeyDown={onKeyDown}
        className="order-last grid grid-cols-6 bg-pitch pb-[env(safe-area-inset-bottom)] sideways:order-none sideways:pb-0 lg:order-none lg:rounded-t-2xl lg:p-1.5"
      >
        {TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            id={`tab-${tab}`}
            aria-selected={tab === current}
            aria-controls="panel"
            tabIndex={tab === current ? 0 : -1}
            onClick={() => onChange(tab)}
            className="relative grid min-h-13 place-content-center justify-items-center gap-0.5 pb-0.5 text-[0.7rem] font-semibold text-dust [font-stretch:88%] transition-colors hover:text-chalk aria-selected:text-chalk [&[aria-selected=true]>svg]:text-ball lg:aria-selected:bg-board sideways:min-h-10 lg:min-h-14 lg:rounded-xl lg:text-xs"
          >
            <svg
              viewBox="0 0 20 20"
              className="size-5 sideways:hidden"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={ICONS[tab]} />
            </svg>
            {tab}
            {tab === "Chat" && unread > 0 && (
              <span className="numeric absolute top-0.5 left-1/2 ml-1.5 min-w-5 rounded-plate bg-lamp px-1 text-center text-sm leading-5 font-bold text-night sideways:ml-4">
                {Math.min(unread, 99)}
                <span className="sr-only"> new</span>
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
}
