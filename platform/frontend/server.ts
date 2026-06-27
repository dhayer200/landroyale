import { createServer } from "http";
import next from "next";
import { WebSocketServer } from "ws";
import { getSession, restoreSessionFromDB } from "./src/lib/game/session";
import { validateSecret, loadSecretsFromDB } from "./src/lib/seatSecrets";
import { runMigrations } from "./src/lib/migrate";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT ?? "3000", 10);
// 0.0.0.0 required in production so Railway/Fly can route traffic in
const hostname = process.env.HOSTNAME ?? (dev ? "localhost" : "0.0.0.0");

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  await runMigrations();
  const server = createServer((req, res) => {
    handle(req, res);
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    if (url.startsWith("/ws/")) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", async (ws, req) => {
    const url = req.url ?? "";
    const match = url.match(/^\/ws\/game\/([^/]+)\/(\d+)(?:\?.*)?$/);
    if (!match) { ws.close(1008, "Invalid WebSocket path"); return; }

    const [, gameId, seatStr] = match;
    const seatIndex = parseInt(seatStr, 10);
    const urlObj = new URL(req.url ?? "", `http://localhost`);
    const providedSecret = urlObj.searchParams.get("secret") ?? "";

    // Load secrets from DB if not in memory (handles server restarts)
    await loadSecretsFromDB(gameId);

    if (!validateSecret(gameId, seatIndex, providedSecret)) {
      ws.send(JSON.stringify({
        type: "error", message: "Invalid seat secret — reconnect from the original tab",
        seq: 0, seatIndex: null, log: [], availableActions: [],
      }));
      ws.close(1008, "Invalid secret");
      return;
    }

    // Try in-memory first, then restore from DB (handles server restarts)
    let session = getSession(gameId) ?? await restoreSessionFromDB(gameId);

    if (!session) {
      ws.send(JSON.stringify({
        type: "error", message: "Game not found — start a new game",
        seq: 0, seatIndex: null, log: [], availableActions: [],
      }));
      ws.close();
      return;
    }

    session.connect(seatIndex, ws);
  });

  server.listen(port, hostname, () => {
    console.log(`> Land Royale ready on http://${hostname}:${port}`);
  });
});
