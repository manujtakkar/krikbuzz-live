import type { Server } from "node:http";
import { WebSocketServer } from "ws";
import type { Hub } from "./hub";

/** Accepts `/ws?matchId=<id>&since=<seq>` on the same port as the REST API. */
export function attachWebSocket(server: Server, hub: Hub): void {
  const wss = new WebSocketServer({
    noServer: true,
    // Compression costs memory and CPU per socket and saves little on messages this small.
    perMessageDeflate: false,
    // Clients never need to send anything.
    maxPayload: 1_024,
  });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      void hub.connect(ws, url.searchParams.get("matchId") ?? "", url.searchParams.get("since"));
    });
  });
}
