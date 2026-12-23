import type { Server } from "node:http";
import { WebSocketServer } from "ws";
import type { Hub } from "./hub";

/** Accepts `/ws?matchId=<id>&since=<seq>` on the same port as the REST API. */
export function attachWebSocket(server: Server, hub: Hub): void {
  const wss = new WebSocketServer({
    noServer: true,
    // Compression costs memory and CPU per socket and saves little on messages this small.
    perMessageDeflate: false,
    // Clients only ever send a wave or a reaction, which are tiny.
    maxPayload: 1_024,
  });

  server.on("upgrade", (request, socket, head) => {
    // Without this, a client that resets the connection right now would crash the process.
    socket.on("error", () => socket.destroy());
    const url = URL.parse(request.url ?? "/", "http://localhost"); // null when it is malformed
    if (url?.pathname !== "/ws") {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      void hub.connect(ws, url.searchParams.get("matchId") ?? "", url.searchParams.get("since"));
    });
  });
}
