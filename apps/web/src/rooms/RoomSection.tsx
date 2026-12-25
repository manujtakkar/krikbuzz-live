import { MATCH } from "../lib/currentMatch";
import type { FeedView } from "../lib/matchFeed";
import { roomStore, saveRoom } from "../lib/room";
import { useStore } from "../lib/store";
import { Rows } from "../tabs/PredictTab";
import { useRoom } from "./useRoom";

/** On the Predict tab: the ranking among friends, or the way to one. */
export function RoomSection({ view, myId }: { view: FeedView; myId: string | undefined }) {
  const mine = useStore(roomStore);
  const isHere = mine?.matchId === MATCH.id;
  const { room, error } = useRoom(isHere ? mine.code : null, 5_000, view.feed.lastResult);
  // Everybody knows how a real match ended, so rooms are for the demo match.
  if (!isHere && MATCH.record) return null;
  if (!isHere) {
    return (
      <a href="/room" className="btn btn-quiet grid place-content-center text-center">
        Play against your friends
      </a>
    );
  }
  return (
    <section aria-labelledby="room-title">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="room-title" className="text-2xl">
          Room {mine.code}
        </h2>
        <button
          className="min-h-11 px-2 text-sm font-medium text-dust underline underline-offset-4"
          onClick={() => saveRoom(null)}
        >
          Leave
        </button>
      </div>
      {room ? (
        <table className="numeric w-full text-left">
          <thead className="sr-only">
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Friend</th>
              <th scope="col">Exact</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <Rows entries={room.ranking} myId={myId} gained={0} />
        </table>
      ) : (
        <p className="text-dust">{error ? error.message : "Loading the room…"}</p>
      )}
    </section>
  );
}
