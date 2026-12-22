import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FormError, Notice, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { mergeChat } from "../lib/feed";
import { timeOf } from "../lib/match";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { requireLogin, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

const MAX_LENGTH = 300;

export function ChatTab({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const { chat } = view.feed;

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
  useLayoutEffect(() => {
    // Follow new messages only when the reader is already near the bottom.
    const scroller = end.current?.closest<HTMLElement>("[data-scroller]");
    if (!scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distance < 240) scroller.scrollTop = scroller.scrollHeight;
  }, [chat, loadState]);

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1">
        {chat.length === 0 && loadState === "loading" && <Notice>Loading the chat…</Notice>}
        {chat.length === 0 && loadState === "failed" && (
          <Notice onRetry={load}>The chat could not be loaded.</Notice>
        )}
        {chat.length === 0 && loadState === "ready" && (
          <Notice>No messages yet. Start the conversation.</Notice>
        )}
        <ol aria-label="Messages, oldest first" className="grid gap-3 pb-3">
          {chat.map((message) => {
            const isMine = message.userId === session?.user.id;
            return (
              <li
                key={message.id}
                className={`max-w-[85%] ${isMine ? "justify-self-end" : "justify-self-start"}`}
              >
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
          })}
        </ol>
        <div ref={end} />
      </div>
      <ChatForm isOffline={view.status === "offline"} />
    </div>
  );
}

function ChatForm({ isOffline }: { isOffline: boolean }) {
  const [text, setText] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();
  const left = MAX_LENGTH - text.length;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || !requireLogin("Join the chat with other fans.")) return;
    setIsBusy(true);
    error.clear();
    try {
      const { message } = await api.sendChat(text);
      matchFeed.update((view) => ({
        ...view,
        feed: { ...view.feed, chat: mergeChat(view.feed.chat, [message]) },
      }));
      setText("");
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void send(event)}
      className="sticky bottom-0 -mx-3 border-t border-line bg-night px-3 py-2 lg:mx-0 lg:px-0"
    >
      <FormError message={error.text} />
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Message</span>
          <input
            className="field"
            value={text}
            onChange={(event) => setText(event.target.value)}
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
      {left <= 50 && <p className="numeric pt-1 text-right text-xs text-dust">{left} characters left</p>}
    </form>
  );
}
