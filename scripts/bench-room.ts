/**
 * `npm run bench:room` (req 24, spec Testing strategy). Starts `wrangler dev` with
 * AUTH_EMULATOR=true, seats 10 clients in one room, and plays games back to back with
 * `rematch`: on every board each client claims the first set at once (one `ok`, the rest
 * `too_slow`) until at least 500 claims are sent. Prints claim-sent to `claim_result` latency,
 * then times the pure claim reducer in Node over the same claim pattern, and exits non-zero
 * when a budget fails.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setsOn } from "@trios/core";
import { emulatorToken, freePort, spawnGroup, stopGroup, waitFor } from "./dev-stack";
import { emptyRoom, reduce, type RoomState, type ServerMsg } from "../apps/server/src/room/reducer";

const CLIENTS = 10;
const TARGET_CLAIMS = 500;
const RTT_P95_MS = 30;
const REDUCER_P99_MS = 5;
const TIMEOUT_MS = Number(process.env.BENCH_TIMEOUT_MS ?? 180_000);

const serverDir = fileURLToPath(new URL("../apps/server/", import.meta.url));
function percentile(xs: number[], p: number): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

const fmt = (xs: number[]) =>
  [50, 95, 99].map((p) => `p${p} ${percentile(xs, p).toFixed(3)} ms`).join(", ");

/** Plays against the live server; resolves with every claim's round-trip ms. */
async function runClients(base: string): Promise<{ games: number; rtts: number[] }> {
  const host = "bench-0";
  const res = await fetch(`${base}/rooms`, {
    headers: { Authorization: `Bearer ${emulatorToken(host)}` },
    method: "POST",
  });
  if (!res.ok) throw new Error(`POST /rooms: ${res.status}`);
  const { code } = (await res.json()) as { code: string };

  const rtts: number[] = [];
  let sent = 0;
  let pending = 0;
  let games = 0;
  let finish!: () => void;
  let fail!: (e: Error) => void;
  const done = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });

  const open = Array.from({ length: CLIENTS }, (_, i) => {
    const uid = `bench-${i}`;
    const ws = new WebSocket(
      `${base.replace("http", "ws")}/rooms/${code}/ws?token=${encodeURIComponent(emulatorToken(uid))}`,
    );
    const inFlight = new Map<number, number>();
    let seq = 0;
    const claim = (board: number[]) => {
      const set = setsOn(board)[0];
      if (!set || sent >= TARGET_CLAIMS) return;
      sent++;
      pending++;
      inFlight.set(++seq, performance.now());
      ws.send(JSON.stringify({ cards: set, seq, type: "claim" }));
    };
    ws.addEventListener("close", (e) => {
      if (sent < TARGET_CLAIMS || pending > 0) fail(new Error(`${uid} closed: ${e.code}`));
    });
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(String(e.data)) as ServerMsg;
      if (msg.type === "claim_result") {
        const t0 = inFlight.get(msg.seq);
        if (t0 === undefined) return;
        inFlight.delete(msg.seq);
        rtts.push(performance.now() - t0);
        pending--;
        if (sent >= TARGET_CLAIMS && pending === 0) finish();
      } else if (msg.type === "set_taken") claim(msg.board);
      else if (msg.type === "game_over") {
        if (uid === host) games++;
      } else if (msg.type === "room_state" && msg.phase === "game") claim(msg.board);
      else if (msg.type === "room_state" && uid === host && games > 0 && sent < TARGET_CLAIMS)
        ws.send(JSON.stringify({ type: "rematch" }));
    });
    return new Promise<WebSocket>((resolve, reject) => {
      ws.addEventListener("open", () => resolve(ws), { once: true });
      ws.addEventListener("error", () => reject(new Error(`${uid} failed to connect`)), {
        once: true,
      });
    });
  });
  const sockets = await Promise.all(open);
  // Join one at a time so seat order (and host) is deterministic.
  for (const ws of sockets) {
    const joined = new Promise((r) => ws.addEventListener("message", r, { once: true }));
    ws.send(JSON.stringify({ localDate: new Date().toISOString().slice(0, 10), type: "join" }));
    await joined;
  }
  sockets[0].send(JSON.stringify({ type: "start" }));
  const timer = setTimeout(
    () => fail(new Error(`bench timed out: ${sent} sent, ${pending} pending, ${games} games over`)),
    TIMEOUT_MS,
  );
  try {
    await done;
  } finally {
    clearTimeout(timer);
    sockets.forEach((ws) => ws.close(1000));
  }
  return { games: games + 1, rtts };
}

/**
 * Req 24's processing budget, timed in Node. The live room's seed is crypto-random and private,
 * so this replays the same pattern on a seeded deck: every board gets one claim per client of
 * its first set, for the same number of claims, with rematches between games.
 */
function timeReducer(claims: number): number[] {
  const uids = Array.from({ length: CLIENTS }, (_, i) => `bench-${i}`);
  let state: RoomState = emptyRoom();
  let game = 0;
  const ctx = () => ({ now: Date.now(), seed: () => `full:bench-${game}` });
  const send = (uid: string, msg: object) => {
    state = reduce(state, { kind: "message", msg, uid, username: uid }, ctx()).state;
  };
  for (const uid of uids) send(uid, { localDate: "2026-11-23", type: "join" });
  send(uids[0], { type: "start" });
  const times: number[] = [];
  for (let n = 0; n < claims;) {
    if (!state.game) {
      game++;
      send(uids[0], { type: "rematch" });
    }
    const cards = setsOn(state.game!.deal.board)[0];
    for (const [seq, uid] of uids.entries()) {
      if (n++ >= claims) break;
      const msg = { cards, seq, type: "claim" };
      const t0 = performance.now();
      state = reduce(state, { kind: "message", msg, uid, username: uid }, ctx()).state;
      times.push(performance.now() - t0);
    }
  }
  return times;
}

async function main(): Promise<number> {
  const persist = mkdtempSync(join(tmpdir(), "trios-bench-"));
  const port = await freePort();
  const inspector = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const migrate = spawnSync(
    "npx",
    ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", persist],
    { cwd: serverDir, env: { ...process.env, CI: "true" }, stdio: "inherit" },
  );
  if (migrate.status !== 0) throw new Error("D1 migrations failed");
  const dev = spawnGroup(
    "npx",
    [
      "wrangler",
      "dev",
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--inspector-port",
      String(inspector),
      "--persist-to",
      persist,
      "--var",
      "AUTH_EMULATOR:true",
      // dev-stack.ts mints tokens for demo-trios, whatever the real project id is.
      "--var",
      "FIREBASE_PROJECT_ID:demo-trios",
      "--show-interactive-dev-session=false",
    ],
    { cwd: serverDir },
  );
  try {
    await waitFor(`${base}/health`);
    const { games, rtts } = await runClients(base);
    const reducer = timeReducer(rtts.length);
    const rttP95 = percentile(rtts, 95);
    const reducerP99 = percentile(reducer, 99);
    console.log(`\nbench:room: ${rtts.length} claims over ${games} games, ${CLIENTS} clients`);
    console.log(`claim round trip:  ${fmt(rtts)} (budget p95 < ${RTT_P95_MS} ms)`);
    console.log(`claim reducer:     ${fmt(reducer)} (budget p99 < ${REDUCER_P99_MS} ms)`);
    const ok = rttP95 < RTT_P95_MS && reducerP99 < REDUCER_P99_MS;
    console.log(ok ? "PASS" : "FAIL: a req 24 budget was missed");
    return ok ? 0 : 1;
  } finally {
    stopGroup(dev);
    rmSync(persist, { force: true, recursive: true });
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e);
    process.exit(1);
  },
);
