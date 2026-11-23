import { CODE_ALPHABET, randomCode } from "@trios/core";
import { type Connection, type ConnectionContext, getServerByName, Server } from "partyserver";
import { verifyIdToken } from "../auth";
import { usernameOf } from "../friends";
import type { Env } from "../index";
import { recordGame } from "./record";
import {
  canSeat,
  emptyRoom,
  reduce,
  type Out,
  type RoomInput,
  type RoomState,
  type ServerMsg,
} from "./reducer";

export const ROOM_CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);
/** Set by the Worker after it verifies the token; any incoming copy is stripped. */
export const UID_HEADER = "x-trios-uid";
export const USERNAME_HEADER = "x-trios-username";

export const CLOSE_BAD_TOKEN = 4401;
export const CLOSE_NO_ROOM = 4404;
export const CLOSE_FULL = 4409;

/** The 15 s all-disconnected rule and the 10-minute empty-lobby deletion (req 21). */
export const EMPTY_GAME_MS = 15_000;
export const EMPTY_LOBBY_MS = 10 * 60_000;

const STORAGE_KEY = "room";
const CREATE_ATTEMPTS = 20;

interface ConnState {
  admitted: true;
  uid: string;
  username: string;
}

/** POST /rooms (req 17): a fresh code, retrying while the code belongs to an active room. */
export async function createRoom(env: Env): Promise<Response> {
  for (let i = 0; i < CREATE_ATTEMPTS; i++) {
    const code = randomCode(4);
    if (await (await getServerByName(env.ROOM, code)).create()) return Response.json({ code });
  }
  return Response.json({ error: "no_code" }, { status: 503 });
}

/**
 * GET /rooms/<code>/ws: the Worker verifies the token before the room sees the socket,
 * so a slow or failed verification never reaches the room's broadcasts.
 */
export async function joinRoom(request: Request, code: string, env: Env): Promise<Response> {
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return new Response("expected websocket", { status: 426 });
  if (!ROOM_CODE_RE.test(code)) return closedSocket(CLOSE_NO_ROOM, "no such room");
  const uid = await verifyIdToken(new URL(request.url).searchParams.get("token") ?? "", env);
  if (!uid) return closedSocket(CLOSE_BAD_TOKEN, "bad token");
  const headers = new Headers(request.headers);
  headers.set(UID_HEADER, uid);
  headers.set(USERNAME_HEADER, (await usernameOf(uid, env)) ?? "");
  return (await getServerByName(env.ROOM, code)).fetch(new Request(request, { headers }));
}

/** A WebSocket that closes with `code` as soon as the client accepts it. */
function closedSocket(code: number, reason: string): Response {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

const stateOf = (c: Connection) => c.state as ConnState | null;

/** Which empty-room alarm a state needs, or null while anyone is connected. */
function emptyKind(s: RoomState | null): "game" | "lobby" | null {
  if (!s || s.seats.some((x) => x.connected)) return null;
  return s.game ? "game" : "lobby";
}

/**
 * One room per code (spec Architecture). All room logic lives in the pure reducer;
 * this class admits sockets, persists every new state before sending, and runs the
 * empty-room alarms. `room` is only a cache of storage: hibernation may evict the
 * object between any two messages, and `onStart` reloads it.
 */
export class RoomDO extends Server<Env> {
  static options = { hibernate: true };

  /** Null until `POST /rooms` creates it, and again once deleted (4404). */
  room: RoomState | null = null;

  /** Registers the room; false when the code is already in use (POST /rooms retries). */
  create(): boolean {
    if (this.room) return false;
    this.commit(null, emptyRoom());
    return true;
  }

  getConnectionTags(_connection: Connection, ctx: ConnectionContext): string[] {
    const uid = ctx.request.headers.get(UID_HEADER);
    return uid ? [uid] : [];
  }

  async onAlarm(): Promise<void> {
    if (this.room?.game) await this.dispatch({ kind: "end_early" });
    else if (emptyKind(this.room) === "lobby") {
      this.room = null;
      await this.ctx.storage.deleteAll();
      // Sockets admitted but never seated would otherwise outlive the room.
      for (const c of this.getConnections()) c.close(CLOSE_NO_ROOM, "no such room");
    }
  }

  onClose(connection: Connection): void {
    const uid = stateOf(connection)?.uid;
    if (!uid || !this.room) return;
    // A reconnect may open the new socket before the old one closes; the seat stays connected.
    for (const c of this.getConnections(uid))
      if (c.id !== connection.id && stateOf(c)?.admitted) return;
    this.dispatch({ kind: "disconnect", uid });
  }

  /** Synchronous up to the admission decision: partyserver has already registered the socket. */
  onConnect(connection: Connection, ctx: ConnectionContext): void {
    const uid = ctx.request.headers.get(UID_HEADER);
    if (!uid) return connection.close(CLOSE_BAD_TOKEN, "bad token");
    if (!this.room) return connection.close(CLOSE_NO_ROOM, "no such room");
    if (!canSeat(this.room, uid)) return connection.close(CLOSE_FULL, "room full");
    connection.setState({
      admitted: true,
      uid,
      username: ctx.request.headers.get(USERNAME_HEADER) ?? "",
    });
  }

  async onMessage(
    connection: Connection,
    raw: string | ArrayBuffer | ArrayBufferView,
  ): Promise<void> {
    const st = stateOf(connection);
    if (!st?.admitted || !this.room || typeof raw !== "string") return;
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    await this.dispatch({ kind: "message", msg, uid: st.uid, username: st.username });
    // The last seat went to someone else between admission and join.
    if ((msg as { type?: unknown } | null)?.type === "join" && !canSeat(this.room, st.uid))
      connection.close(CLOSE_FULL, "room full");
  }

  onRequest(): Response {
    return new Response("not found", { status: 404 });
  }

  onStart(): void {
    this.room = this.ctx.storage.kv.get<RoomState>(STORAGE_KEY) ?? null;
    // A restart (deploy, crash) drops every socket without an onClose; a seat still marked
    // connected with no live socket would otherwise block the empty-room alarms forever.
    const live = new Set([...this.getConnections()].map((c) => stateOf(c)?.uid));
    for (const seat of this.room?.seats ?? [])
      if (seat.connected && !live.has(seat.uid))
        void this.dispatch({ kind: "disconnect", uid: seat.uid });
  }

  /** Stores the new state and moves the empty-room alarm when emptiness changed. */
  private commit(prev: RoomState | null, next: RoomState): void {
    this.room = next;
    this.ctx.storage.kv.put(STORAGE_KEY, next);
    const kind = emptyKind(next);
    if (kind === emptyKind(prev)) return;
    void (kind
      ? this.ctx.storage.setAlarm(Date.now() + (kind === "game" ? EMPTY_GAME_MS : EMPTY_LOBBY_MS))
      : this.ctx.storage.deleteAlarm());
  }

  private dispatch(input: RoomInput): Promise<void> | void {
    const prev = this.room!;
    const { ended, out, state } = reduce(prev, input, { now: Date.now() });
    // Persisted before any send (spec Data model); the output gate holds sends until it lands.
    if (state !== prev) this.commit(prev, state);
    if (!ended) return this.sendAll(out);
    // game_over waits for the ratings, and no other event runs meanwhile, so the order of
    // broadcasts (and `v`) holds. A failed write still ends the game, just without ratings.
    return this.ctx.blockConcurrencyWhile(async () => {
      const ratings = await recordGame(this.name, ended, this.env).catch((e: unknown) => {
        console.error("game-end write failed", e);
        return null;
      });
      for (const { msg } of out) if (msg.type === "game_over") msg.ratings = ratings;
      this.sendAll(out);
    });
  }

  /** Room data only ever goes to admitted sockets, never through an unfiltered broadcast. */
  private send(to: string | null, msg: ServerMsg): void {
    const text = JSON.stringify(msg);
    for (const c of this.getConnections(to ?? undefined)) {
      if (!stateOf(c)?.admitted) continue;
      try {
        c.send(text);
      } catch {
        // Socket already closing; its onClose handles the seat.
      }
    }
  }

  private sendAll(out: Out[]): void {
    for (const { msg, to } of out) this.send(to, msg);
  }
}
