import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BallMessage, ChatMessage } from "@krikbuzz/shared";
import { BallChip } from "../components/BallChip";
import { FormError, Notice, useRequestError } from "../components/Notice";
import { YourName } from "../components/YourName";
import { api } from "../lib/api";
import { chatLines } from "../lib/chatLines";
import { mergeChat } from "../lib/feed";
import { timeOf } from "../lib/match";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { sessionStore } from "../lib/session";
import { Store, useStore } from "../lib/store";

const MAX_LENGTH = 300;

/** Lives outside the tab, so a half-written message is still there after a look at another tab. */
const draft = new Store("");

export function ChatTab({ view, onReplay }: { view: FeedView; onReplay(ball: BallMessage): void }) {
  const session = useStore(sessionStore);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const { chat, balls } = view.feed;
  const lines = chatLines(chat, balls);
  const newest = lines.at(-1)?.key;

  const load = useCallback(() => {
    api
      .chatHistory()
      .then(({ messages }) => {
        matchFeed.update((current) => ({
          ...current,
          feed: { ...current.feed, chat: mergeChat(current.feed.chat, messages) },
        }));
        setLoadState("ready");
      })
      .catch(() => setLoadState("failed"));
  }, []);
  useEffect(load, [load]);

  const end = useRef<HTMLDivElement>(null);
  const previousHeight = useRef(0);
  const follow = useCallback(() => {
    const scroller = end.current?.closest<HTMLElement>("[data-scroller]");
    if (!scroller) return;
    // Follow new lines only when the reader was near the end before they came.
    const distance = previousHeight.current - scroller.scrollTop - scroller.clientHeight;
    if (distance < 120) scroller.scrollTop = scroller.scrollHeight;
    previousHeight.current = scroller.scrollHeight;
  }, []);
  useLayoutEffect(follow, [follow, chat, newest, loadState]);

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1">
        <ol aria-label="Messages and big moments, oldest first" className="grid gap-3 pb-3">
          {lines.map((line) =>
            line.kind === "moment" ? (
              <Moment key={line.key} ball={line.ball} onReplay={onReplay} />
            ) : (
              <Message
                key={line.key}
                message={line.message}
                isMine={line.message.userId === session?.user.id}
              />
            ),
          )}
        </ol>
        {chat.length === 0 && loadState === "loading" && <Notice>Loading the chat…</Notice>}
        {chat.length === 0 && loadState === "failed" && (
          <Notice onRetry={load}>The chat could not be loaded.</Notice>
        )}
        {chat.length === 0 && loadState === "ready" && (
          <Notice>No messages yet. Start the conversation.</Notice>
        )}
        <div ref={end} />
      </div>
      <ChatForm isOffline={view.status === "offline"} onResize={follow} />
    </div>
  );
}

function Message({ message, isMine }: { message: ChatMessage; isMine: boolean }) {
  return (
    <li className={`max-w-[85%] ${isMine ? "justify-self-end" : "justify-self-start"}`}>
      <p className={`text-xs text-dust ${isMine ? "text-right" : ""}`}>
        {isMine ? "You" : message.name}, {timeOf(message.createdAt)}
      </p>
      {/* React escapes the text, so a message can never become HTML. */}
      <p
        className={`rounded-lg px-3 py-2 leading-snug break-words whitespace-pre-wrap ${isMine ? "bg-board" : "bg-pitch ring-1 ring-line"}`}
      >
        {message.text}
      </p>
    </li>
  );
}

/** A wicket or a six. A tap plays it again on the ground. */
function Moment({ ball, onReplay }: { ball: BallMessage; onReplay(ball: BallMessage): void }) {
  return (
    <li className="justify-self-center">
      <button
        className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm text-dust hover:bg-pitch hover:text-chalk"
        onClick={() => onReplay(ball)}
      >
        <BallChip label={ball.label} size="sm" />
        <span>{ball.wicket ? `${ball.playerOut} is out` : `${ball.batter} hits a six`}</span>
        <span className="numeric">
          {ball.score.runs}/{ball.score.wickets}
        </span>
        <span className="sr-only">. Show it again</span>
      </button>
    </li>
  );
}

function ChatForm({ isOffline, onResize }: { isOffline: boolean; onResize(): void }) {
  const text = useStore(draft);
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();
  const left = MAX_LENGTH - text.length;
  const isNearLimit = left <= 50;
  // An error or the counter makes the form higher, which must not hide the newest message.
  useLayoutEffect(onResize, [onResize, error.text, isNearLimit]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setIsBusy(true);
    error.clear();
    try {
      const { message } = await api.sendChat(text);
      matchFeed.update((view) => ({
        ...view,
        feed: { ...view.feed, chat: mergeChat(view.feed.chat, [message]) },
      }));
      draft.set("");
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void send(event)}
      className="sticky bottom-0 -mx-4 border-t border-line bg-night px-4 py-2 lg:mx-0 lg:px-0"
    >
      <FormError message={error.text} />
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Message</span>
          <input
            className="field"
            value={text}
            onChange={(event) => draft.set(event.target.value)}
            maxLength={MAX_LENGTH}
            placeholder={isOffline ? "You are offline" : "Say something about the match"}
            disabled={isOffline}
            autoComplete="off"
            enterKeyHint="send"
          />
        </label>
        <button className="btn" disabled={isBusy || isOffline || error.isWaiting || !text.trim()}>
          Send
        </button>
      </div>
      <YourName />
      {isNearLimit && <p className="numeric pt-1 text-right text-xs text-dust">{left} characters left</p>}
    </form>
  );
}
