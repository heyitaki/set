/**
 * The second player for the e2e room flow (spec Testing strategy). Maestro cannot open a
 * WebSocket, so the flow reads the room code off the simulator and POSTs it to this bot's
 * control server; the bot picks its username, joins the room over WS, and takes the first
 * set on the board once the host starts the game.
 */
import { createServer, type Server } from "node:http";
import { setsOn } from "@trios/core";
import { emulatorToken } from "./dev-stack";

export const BOT_UID = "e2e-bot";
export const BOT_USERNAME = "e2ebot";
// Long enough for the simulator to render the board before the score changes.
const CLAIM_DELAY_MS = 1500;

type Msg = { type: string; phase?: string; board?: number[]; result?: string };

async function join(api: string, code: string): Promise<WebSocket> {
  const auth = { Authorization: `Bearer ${emulatorToken(BOT_UID)}` };
  const res = await fetch(`${api}/me/username`, {
    body: JSON.stringify({ username: BOT_USERNAME }),
    headers: { ...auth, "content-type": "application/json" },
    method: "PUT",
  });
  if (!res.ok) throw new Error(`PUT /me/username: ${res.status}`);

  const ws = new WebSocket(
    `${api.replace("http", "ws")}/rooms/${code}/ws?token=${encodeURIComponent(emulatorToken(BOT_UID))}`,
  );
  let claimed = false;
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(String(e.data)) as Msg;
    console.log(
      `e2e-bot: ${msg.type}${msg.phase ? ` ${msg.phase}` : ""}${msg.result ? ` ${msg.result}` : ""}`,
    );
    if (msg.type !== "room_state" || msg.phase !== "game" || claimed) return;
    claimed = true;
    const cards = setsOn(msg.board!)[0];
    setTimeout(() => ws.send(JSON.stringify({ cards, seq: 1, type: "claim" })), CLAIM_DELAY_MS);
  });
  ws.addEventListener("close", (e) => console.log(`e2e-bot: closed ${e.code}`));
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", () => reject(new Error("e2e-bot: WS failed")), { once: true });
  });
  ws.send(JSON.stringify({ localDate: new Date().toISOString().slice(0, 10), type: "join" }));
  return ws;
}

/** Listens on `port`; `POST /join` with the room code as the body joins that room. */
export function startBot(api: string, port: number): Promise<{ close(): void }> {
  const sockets: WebSocket[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk));
    req.on("end", () => {
      if (req.method !== "POST" || req.url !== "/join") return res.writeHead(404).end();
      join(api, body.trim().toUpperCase()).then(
        (ws) => {
          sockets.push(ws);
          res.writeHead(200).end("joined");
        },
        (e: unknown) => {
          console.error(e);
          res.writeHead(500).end(String(e));
        },
      );
    });
  });
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () =>
      resolve({
        close: () => {
          sockets.forEach((ws) => ws.close(1000));
          server.close();
        },
      }),
    ),
  );
}
