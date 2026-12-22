import { useEffect, useRef, useState } from "react";
import { Announcer } from "./components/Announcer";
import { Header } from "./components/Header";
import { LoginDialog } from "./components/LoginDialog";
import { Scoreboard } from "./components/Scoreboard";
import { matchFeed } from "./lib/matchFeed";
import { useStore } from "./lib/store";
import { AskTab } from "./tabs/AskTab";
import { ChatTab } from "./tabs/ChatTab";
import { LiveTab } from "./tabs/LiveTab";
import { PredictTab } from "./tabs/PredictTab";
import { ScorecardTab } from "./tabs/ScorecardTab";

const TABS = ["Live", "Predict", "Chat", "Scorecard", "Ask"] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const view = useStore(matchFeed);
  const [tab, setTab] = useState<Tab>("Live");
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => matchFeed.start(), []);

  function open(next: Tab) {
    setTab(next);
    scroller.current?.scrollTo({ top: 0 });
  }

  return (
    <div className="mx-auto flex h-dvh max-w-6xl flex-col lg:px-6">
      <Header status={view.status} />
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-8">
        <div className="lg:row-span-2">
          <Scoreboard view={view} />
        </div>
        {/* Below the content on phones, within reach of a thumb. Above it on wide screens. */}
        <TabBar current={tab} onChange={open} />
        <main className="flex min-h-0 flex-1 flex-col">
          <div
            ref={scroller}
            data-scroller
            id="panel"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 [overflow-anchor:none] lg:px-1 lg:pb-8"
          >
            {tab === "Live" && <LiveTab view={view} />}
            {tab === "Predict" && <PredictTab view={view} />}
            {tab === "Chat" && <ChatTab view={view} />}
            {tab === "Scorecard" && <ScorecardTab view={view} />}
            {tab === "Ask" && <AskTab isOffline={view.status === "offline"} />}
          </div>
        </main>
      </div>
      <Announcer balls={view.feed.balls} />
      <LoginDialog />
    </div>
  );
}

function TabBar({ current, onChange }: { current: Tab; onChange(tab: Tab): void }) {
  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = TABS[(TABS.indexOf(current) + step + TABS.length) % TABS.length]!;
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label="Match centre"
      onKeyDown={onKeyDown}
      className="order-last grid grid-cols-5 border-t border-line bg-pitch pb-[env(safe-area-inset-bottom)] lg:order-none lg:flex lg:gap-6 lg:border-t-0 lg:border-b lg:bg-transparent"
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
          className="min-h-13 border-t-3 border-transparent text-sm font-medium text-dust aria-selected:border-lamp aria-selected:text-chalk lg:min-h-12 lg:border-t-0 lg:border-b-3 lg:text-base"
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
