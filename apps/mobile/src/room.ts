import { hasSet, LOCKOUT_MS } from "@set/core";
import PartySocket from "partysocket";
import { useEffect, useReducer, useRef } from "react";
// Type-only: the protocol types live with the server's reducer (spec Architecture).
import type { ServerMsg } from "../../server/src/room/reducer";
import { track } from "./analytics";
import { idToken } from "./auth";
import { API_URL } from "./config";
import { localDate, saveMultiplayerGame } from "./db";
import { feedback } from "./feedback";
import { useGather } from "./gather";

type Msg<T extends ServerMsg["type"]> = Extract<ServerMsg, { type: T }>;
export type PublicSeat = Msg<"room_state">["seats"][number];
export type GameOver = Pick<Msg<"game_over">, "breakdown" | "ratings">;

/** Close codes that end the attempt instead of reconnecting (spec Architecture, UI/UX). */
export const CLOSE_MESSAGES: Record<number, string> = {
  4401: "Sign in again to join this room",
  4404: "No room with that code",
  4409: "Room is full",
};

const TOAST_MS = 1500;
// A reply this late is taken as lost.
const CLAIM_TIMEOUT_MS = 5000;
const JOIN_TIMEOUT_MS = 10_000;
/** For game_over after the last set, which waits for the ratings write. */
const END_TIMEOUT_MS = 30_000;
/** The end of each wait, in which messages queued during a suspension go first. */
const DRAIN_MS = 500;

interface RoomView {
  board: number[];
  deckLeft: number;
  /** A terminal close's message; the socket is done. */
  error: string | null;
  gameOver: GameOver | null;
  host: string | null;
  lastTake: { by: string; cards: number[]; n: number } | null;
  lastMiss: { cards: number[]; n: number } | null;
  /** `performance.now()` the player's lockout ends at (req 12). */
  lockoutUntil?: number;
  /** Seq of the claim awaiting its `claim_result`, if any. */
  pending: number | null;
  /** Null until the first `room_state`. */
  phase: "game" | "lobby" | null;
  /** True while the socket is down or waiting for the `room_state` that resyncs it. */
  reconnecting: boolean;
  scores: Record<string, number>;
  seats: PublicSeat[];
  selected: number[];
  teams: string[][] | null;
  toast: string | null;
}

const initial = (): RoomView => ({
  board: [],
  deckLeft: 0,
  error: null,
  gameOver: null,
  host: null,
  lastTake: null,
  lastMiss: null,
  pending: null,
  phase: null,
  reconnecting: false,
  scores: {},
  seats: [],
  selected: [],
  teams: null,
  toast: null,
});

// Every live room socket, so account deletion can leave rooms first (req 30).
const sockets = new Set<PartySocket>();

/** Closes every room connection; each seat stays as a disconnected seat (req 30). */
export function closeRooms(): void {
  sockets.forEach((ws) => ws.close());
  sockets.clear();
}

/** A server epoch-ms deadline as a local `performance.now()` one, capped at a full lockout. */
const localDeadline = (until: number) =>
  performance.now() + Math.min(LOCKOUT_MS, Math.max(0, until - Date.now()));

/**
 * One room connection (reqs 17-22). The socket's async `query` fetches a fresh ID token
 * on every reconnect; each open sends `join`, and until the `room_state` that answers it
 * the board stays frozen and broadcasts are ignored, since that snapshot supersedes them.
 */
export function useRoom(code: string, uid: string) {
  const ref = useRef<RoomView>(null);
  ref.current ??= initial();
  const r = ref.current;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const gather = useGather(rerender);
  const socket = useRef<PartySocket>(null);
  // Replies go to every device of the account, so each counts from its own start.
  const seq = useRef(Math.floor(Math.random() * 1e9));
  const pendingCards = useRef<number[]>([]);
  /** This player's last accepted set, on `r.board` until its `set_taken` arrives. */
  const accepted = useRef<number[]>([]);
  const replyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Last broadcast `v`; null until a `room_state` syncs this connection. */
  const lastV = useRef<number | null>(null);
  const joined = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Reconnects for a fresh room_state. */
  const resync = () => {
    lastV.current = null;
    r.reconnecting = true;
    socket.current?.reconnect();
  };

  /** Resyncs if `waiting` still holds after `ms`: a lost reply would leave the board frozen. */
  const expectReply = (ms: number, waiting = () => true) => {
    clearTimeout(replyTimer.current);
    const late = () => {
      if (!waiting()) return;
      resync();
      rerender();
    };
    // A timer overdue from a suspension can run before the messages that came meanwhile.
    replyTimer.current = setTimeout(() => {
      replyTimer.current = setTimeout(late, DRAIN_MS);
    }, ms - DRAIN_MS);
  };

  useEffect(() => {
    const ws = new PartySocket({
      basePath: `rooms/${code}/ws`,
      host: API_URL,
      query: async () => ({ token: await idToken(uid) }),
      shouldReconnectOnClose: (e) => !(e.code in CLOSE_MESSAGES),
    });
    socket.current = ws;
    sockets.add(ws);
    const send = (m: object) => ws.send(JSON.stringify(m));

    const showToast = (text: string) => {
      r.toast = text;
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => {
        r.toast = null;
        rerender();
      }, TOAST_MS);
    };

    const onMessage = (m: ServerMsg) => {
      if (m.type === "pong") return;
      if (m.type === "claim_result") {
        if (m.seq !== r.pending) return;
        // Any answer to our claim clears the selection (Behavior notes).
        r.pending = null;
        r.selected = [];
        if (m.result === "ok") {
          accepted.current = pendingCards.current;
          feedback.set();
        } else if (m.result === "too_slow") showToast("Too slow");
        else {
          if (m.result === "invalid") {
            r.lastMiss = { cards: pendingCards.current, n: (r.lastMiss?.n ?? 0) + 1 };
            feedback.miss();
          }
          r.lockoutUntil =
            m.result === "invalid"
              ? performance.now() + LOCKOUT_MS
              : localDeadline(m.lockout_until!);
        }
        pendingCards.current = [];
        return;
      }
      if (m.type === "room_state") {
        // The first snapshot means this hook's join was admitted; reconnects don't count.
        if (!joined.current) track("room_joined");
        joined.current = true;
        // A pending claim's reply may have been lost with the old connection; its three
        // cards would otherwise stay selected with nothing in flight. A snapshot sent because
        // another of the account's devices joined leaves the claim in flight.
        if (lastV.current === null || m.phase !== r.phase) {
          clearTimeout(replyTimer.current);
          if (r.pending !== null) r.selected = [];
          r.pending = null;
          pendingCards.current = [];
        }
        lastV.current = m.v;
        r.selected = r.selected.filter((c) => m.board.includes(c));
        accepted.current = [];
        r.board = m.board;
        r.deckLeft = m.deck_left;
        r.host = m.host;
        r.phase = m.phase;
        r.reconnecting = false;
        r.scores = m.scores;
        r.seats = m.seats;
        r.teams = m.teams;
        const until = m.lockouts[uid];
        r.lockoutUntil = until === undefined ? undefined : localDeadline(until);
        if (m.phase === "game") r.gameOver = null;
        return;
      }
      if (lastV.current === null) return;
      if (m.v !== lastV.current + 1) {
        // A missed broadcast.
        resync();
        return;
      }
      lastV.current = m.v;
      switch (m.type) {
        case "game_over": {
          clearTimeout(replyTimer.current);
          r.gameOver = { breakdown: m.breakdown, ratings: m.ratings };
          r.selected = [];
          r.pending = null;
          pendingCards.current = [];
          const me = m.breakdown.players.find((p) => p.uid === uid);
          if (me) saveMultiplayerGame({ rank: me.rank, sets: me.sets });
          track("match_finished", { rank: me?.rank ?? 0, sets: me?.sets ?? 0 });
          return;
        }
        case "player_update":
          r.host = m.host;
          r.seats = m.seats;
          r.teams = m.teams;
          return;
        case "set_taken":
          accepted.current = [];
          r.lastTake = { by: m.by, cards: m.cards, n: (r.lastTake?.n ?? 0) + 1 };
          // Req 20: a taken card in the selection clears the whole selection.
          if (r.selected.some((c) => m.cards.includes(c))) r.selected = [];
          r.board = m.board;
          r.deckLeft = m.deck_left;
          r.scores = m.scores;
          // Replaces a pending claim's shorter wait, whose reconnect would miss the game_over.
          if (!hasSet(r.board)) expectReply(END_TIMEOUT_MS);
          return;
      }
    };

    ws.addEventListener("open", () => {
      send({ localDate: localDate(new Date()), type: "join" });
      expectReply(JOIN_TIMEOUT_MS);
    });
    ws.addEventListener("message", (e: MessageEvent) => {
      onMessage(JSON.parse(e.data) as ServerMsg);
      rerender();
    });
    ws.addEventListener("close", (e: CloseEvent) => {
      clearTimeout(replyTimer.current);
      lastV.current = null;
      if (e.code in CLOSE_MESSAGES) r.error = CLOSE_MESSAGES[e.code];
      else r.reconnecting = true;
      rerender();
    });
    return () => {
      clearTimeout(toastTimer.current);
      clearTimeout(replyTimer.current);
      sockets.delete(ws);
      ws.close();
    };
    // One socket per screen; the code and uid are fixed for its lifetime.
  }, []);

  const send = (m: object) => {
    socket.current?.send(JSON.stringify(m));
  };

  /** Tap 1 and 2 highlight; tap 3 sends the claim and waits on its reply (Behavior notes). */
  const tap = (id: number) => {
    if (r.phase !== "game" || r.reconnecting || r.pending !== null) return false;
    if (r.lockoutUntil !== undefined && performance.now() < r.lockoutUntil) return false;
    // A taken card stays drawn until its set_taken arrives and the new board renders.
    if (!r.board.includes(id) || accepted.current.includes(id)) return false;
    feedback.tap();
    const before = r.selected;
    r.selected = r.selected.includes(id) ? r.selected.filter((c) => c !== id) : [...r.selected, id];
    if (r.selected.length === 3) {
      const claim = (r.pending = ++seq.current);
      // With no set left, set_taken's wait for game_over is already running.
      if (hasSet(r.board)) expectReply(CLAIM_TIMEOUT_MS, () => r.pending === claim);
      pendingCards.current = [...r.selected];
      send({ cards: r.selected, seq: claim, type: "claim" });
    }
    gather.tapped(before, r.selected.length === 3);
  };

  const dismissGameOver = () => {
    r.gameOver = null;
    rerender();
  };

  return { ...r, dismissGameOver, selected: gather.drawn(r.selected), send, tap };
}
