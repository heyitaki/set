import { setsOn, startDeal, takeSet, thirdCard } from "@set/core";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet } from "react-native";
import RoomScreen from "../app/r/[code]";
import { Board, boardLayout } from "../components/Board";
import * as CardModule from "../components/Card";
import { playedDates, useGamesVersion } from "../db";
import { useBoardGame } from "../game/useBoardGame";
import { GATHER_MS, useGather } from "../gather";
import { useRoom } from "../room";
import { updateSettings } from "../settings";

const mockScreenOptions = jest.fn<void, [Record<string, unknown>]>();
jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options: Record<string, unknown> }) => {
      mockScreenOptions(options);
      return null;
    },
  },
  router: { back: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ code: "QX7K" }),
}));
jest.mock("../account", () => ({ useAccount: () => ({ uid: "me", username: "me" }) }));

jest.mock("expo-haptics", () => ({
  ImpactFeedbackStyle: { Light: "light", Heavy: "heavy" },
  NotificationFeedbackType: { Error: "error", Success: "success" },
  impactAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
}));

jest.mock("partysocket", () => {
  class FakeSocket {
    static last: FakeSocket;
    listeners: Record<string, ((e: unknown) => void)[]> = {};
    // As partysocket does, for a socket that is open.
    reconnect = jest.fn(() => this.emit("close", { code: 1000 }));
    close = jest.fn();
    send = jest.fn();
    constructor() {
      FakeSocket.last = this;
    }
    addEventListener(type: string, fn: (e: unknown) => void) {
      (this.listeners[type] ??= []).push(fn);
    }
    emit(type: string, e: unknown) {
      this.listeners[type]?.forEach((fn) => fn(e));
    }
  }
  return { __esModule: true, default: FakeSocket };
});

const socket = () =>
  (
    jest.requireMock("partysocket") as {
      default: { last: { emit(type: string, e: unknown): void; reconnect: jest.Mock } };
    }
  ).default.last;
const server = (msg: object) => act(() => socket().emit("message", { data: JSON.stringify(msg) }));
const roomState = (board: number[]) => ({
  board,
  deck_left: 69,
  host: "me",
  lockouts: {},
  phase: "game",
  scores: {},
  seats: [],
  teams: null,
  type: "room_state",
  v: 1,
});
const setTaken = (by: string, cards: number[], board: number[], deck_left = 0) => ({
  board,
  by,
  cards,
  deck_left,
  scores: { [by]: 1 },
  type: "set_taken",
  v: 2,
});
const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
// Steps in 5ms acts, so React renders between them: a ghost reports its end from the UI thread
// in a microtask, which one long act would only render at its end.
async function play(ms: number) {
  for (let t = 0; t < ms || t === 0; t += 5)
    await act(async () => jest.advanceTimersByTime(Math.min(5, ms - t)));
}
const seed = "full:ABCDEFGHJKMN";

let mockReduce = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  useReducedMotion: () => mockReduce,
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  // Claims count up from a random start; 0 makes the first one 1.
  jest.spyOn(Math, "random").mockReturnValue(0);
  mockReduce = false;
  updateSettings({ haptics: true, sounds: false });
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.mocked(Math.random).mockRestore();
  updateSettings({ haptics: true, sounds: true });
});

test("a solo completing tap gives the set haptics at once and replaces the board immediately", async () => {
  const { result } = await renderHook(() => useBoardGame("full", seed, jest.fn()));
  await advance(500);
  const cards = setsOn(result.current.board)[0];
  await act(() => result.current.tap(cards[0]));
  await act(() => result.current.tap(cards[1]));
  jest.mocked(Haptics.impactAsync).mockClear();
  await act(() => result.current.tap(cards[2]));
  expect(result.current.board.some((id) => cards.includes(id))).toBe(false);
  expect(result.current.lastTake).toMatchObject({ cards, n: 1 });
  expect(jest.mocked(Haptics.impactAsync).mock.calls).toEqual([
    [Haptics.ImpactFeedbackStyle.Heavy],
  ]);
  expect(jest.mocked(Haptics.notificationAsync).mock.calls).toEqual([
    [Haptics.NotificationFeedbackType.Success],
  ]);
});

test("a touch on a taken card that is still drawn selects nothing", async () => {
  const { result } = await renderHook(() => useBoardGame("full", seed, jest.fn()));
  await advance(500);
  const cards = setsOn(result.current.board)[0];
  const { tap } = result.current;
  await act(() => {
    for (const id of cards) tap(id);
    tap(cards[0]);
  });
  await advance(GATHER_MS);
  expect(result.current.takes).toBe(1);
  expect(result.current.selected).toEqual([]);
});

test("the solo clock advances by whole seconds and a trial still ends on its exact deadline", async () => {
  const onFinish = jest.fn();
  const { result } = await renderHook(() =>
    useBoardGame("trial60", "trial60:ABCDEFGHJKMN", onFinish),
  );
  await advance(900);
  expect(result.current.elapsed).toBe(0);
  await advance(1000);
  expect(result.current.elapsed).toBe(1);
  await advance(58_000);
  expect(onFinish).not.toHaveBeenCalled();
  await advance(100);
  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(result.current.elapsed).toBe(60);
});

test("a solo take queues its render after the set haptic instead of ahead of it", async () => {
  // expo-haptics runs an impact as a later JS-thread task, so a synchronous render would run first.
  const transition = jest.spyOn(React, "startTransition");
  const { result } = await renderHook(() => useBoardGame("full", seed, jest.fn()));
  await advance(500);
  const cards = setsOn(result.current.board)[0];
  await act(() => result.current.tap(cards[0]));
  await act(() => result.current.tap(cards[1]));
  transition.mockClear();
  jest.mocked(Haptics.impactAsync).mockClear();
  await act(() => result.current.tap(cards[2]));
  expect(transition).toHaveBeenCalledTimes(1);
  expect(jest.mocked(Haptics.impactAsync).mock.invocationCallOrder[0]).toBeLessThan(
    transition.mock.invocationCallOrder[0],
  );
  transition.mockRestore();
});

test("a solo tap that leaves the claim open gives its haptic at once and draws later", async () => {
  const { result } = await renderHook(() => useBoardGame("full", seed, jest.fn()));
  const [a] = result.current.board;
  await act(() => result.current.tap(a));
  expect(jest.mocked(Haptics.impactAsync).mock.calls).toEqual([
    [Haptics.ImpactFeedbackStyle.Light],
  ]);
  expect(result.current.selected).toEqual([]);
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([a]);
});

test("a screen that closes while a tap waits drops the wait and the held selection", async () => {
  const rerender = jest.fn();
  const { result, unmount } = await renderHook(() => useGather(rerender));
  result.current.tapped([1], false);
  expect(result.current.drawn([1, 2])).toEqual([1]);
  await unmount();
  expect(result.current.drawn([1, 2])).toEqual([1, 2]);
  jest.advanceTimersByTime(GATHER_MS);
  expect(rerender).not.toHaveBeenCalled();
});

test("a solo miss replaces the third tap haptic and preserves the claimed cards for shaking", async () => {
  const { result } = await renderHook(() => useBoardGame("full", seed, jest.fn()));
  const [a, b] = result.current.board;
  const cards = [
    a,
    b,
    result.current.board.find((c) => c !== a && c !== b && c !== thirdCard(a, b))!,
  ];
  await act(() => result.current.tap(cards[0]));
  await act(() => result.current.tap(cards[1]));
  jest.mocked(Haptics.impactAsync).mockClear();
  await act(() => result.current.tap(cards[2]));
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
  expect(result.current.lastMiss).toEqual({ cards, n: 1 });
});

test("room take counters advance and invalid replies retain the sent claim after selection clears", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  expect(result.current.lastTake).toBeNull();
  expect(result.current.lastMiss).toBeNull();
  const cards = setsOn(deal.board)[0];
  for (const id of cards) await act(() => result.current.tap(id));
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(3);
  const next = takeSet(deal, cards).state;
  await server(setTaken("bo", cards, next.board, next.deck.length));
  expect(result.current.lastTake).toEqual({ by: "bo", cards, n: 1 });
  expect(result.current.selected).toEqual([]);
  await server({ result: "invalid", seq: 1, type: "claim_result" });
  expect(result.current.lastMiss).toEqual({ cards, n: 1 });
  await server({ result: "invalid", seq: 1, type: "claim_result" });
  expect(result.current.lastMiss?.n).toBe(1);

  const second = setsOn(next.board)[0];
  await server({
    board: takeSet(next, second).state.board,
    by: "me",
    cards: second,
    deck_left: next.deck.length - 3,
    scores: { bo: 1, me: 1 },
    type: "set_taken",
    v: 3,
  });
  expect(result.current.lastTake).toEqual({ by: "me", cards: second, n: 2 });
});

test("a room touch on a taken card that is still drawn selects nothing", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  await server(setTaken("bo", cards, next.board, next.deck.length));
  await act(() => result.current.tap(cards[0]));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  await act(() => result.current.tap(next.board[0]));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([next.board[0]]);
});

test("a room touch between an accepted claim and its set_taken cannot select a taken card", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  const cards = setsOn(deal.board)[0];
  for (const id of cards) await act(() => result.current.tap(id));
  await server({ result: "ok", seq: 1, type: "claim_result" });
  for (const id of cards) await act(() => result.current.tap(id));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
  // The rest of the board stays live, and a new deal may hold the same cards.
  const other = deal.board.find((id) => !cards.includes(id))!;
  await act(() => result.current.tap(other));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([other]);
  await server({ ...roomState(deal.board), v: 2 });
  await act(() => result.current.tap(cards[0]));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([other, cards[0]]);
});

test("a room claim with no reply for 5 s resyncs the room, and the snapshot frees the board", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  const cards = setsOn(deal.board)[0];
  for (const id of cards) await act(() => result.current.tap(id));
  await advance(4999);
  expect(socket().reconnect).not.toHaveBeenCalled();
  await advance(1);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
  expect(result.current.reconnecting).toBe(true);
  // A broadcast from before the resync is superseded by its snapshot.
  await server({ host: "bo", seats: [], teams: null, type: "player_update", v: 2 });
  expect(result.current.host).toBe("me");
  await server({ ...roomState(deal.board), v: 9 });
  expect(result.current).toMatchObject({ pending: null, reconnecting: false, selected: [] });
  await act(() => result.current.tap(cards[0]));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([cards[0]]);
  await advance(5000);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
});

test("a pending claim waits 30 s for game_over after another player takes the last set", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState([0, 1, 2, 3]));
  for (const id of [0, 1, 2]) await act(() => result.current.tap(id));
  await server(setTaken("bo", [0, 1, 2], [3]));
  expect(result.current.pending).toBe(1);
  expect(setsOn(result.current.board)).toHaveLength(0);
  await advance(29_999);
  expect(socket().reconnect).not.toHaveBeenCalled();
  expect(result.current.reconnecting).toBe(false);
  // But a game_over that never arrives does not hold the room for good.
  await advance(1);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
});

test("a game_over in time ends the wait after the last set", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState([0, 1, 2, 3]));
  for (const id of [0, 1, 2]) await act(() => result.current.tap(id));
  await server(setTaken("bo", [0, 1, 2], [3]));
  await advance(10_000);
  await server({ breakdown: { players: [] }, ratings: null, type: "game_over", v: 3 });
  await advance(60_000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("a game_over lost after our last set reconnects after 30 s", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState([0, 1, 2, 3]));
  for (const id of [0, 1, 2]) await act(() => result.current.tap(id));
  await server({ result: "ok", seq: 1, type: "claim_result" });
  await server(setTaken("me", [0, 1, 2], [3]));
  await advance(29_999);
  expect(socket().reconnect).not.toHaveBeenCalled();
  await advance(1);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
});

test("a claim on a board with no set left does not shorten the wait for game_over", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState([0, 1, 2, 3, 4, 9]));
  await server(setTaken("bo", [0, 1, 2], [3, 4, 9]));
  for (const id of [3, 4, 9]) await act(() => result.current.tap(id));
  expect(result.current.pending).toBe(1);
  await advance(29_999);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("a take that leaves a set on the board starts no wait for game_over", async () => {
  await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  await server(setTaken("bo", cards, next.board, next.deck.length));
  await advance(60_000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("a reconnect's room_state drops a selected card that was taken meanwhile", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState([0, 1, 2, 3]));
  for (const id of [0, 3]) await act(() => result.current.tap(id));
  await advance(GATHER_MS);
  await act(() => socket().emit("close", { code: 1006 }));
  await server({ ...roomState([0, 1, 2]), v: 5 });
  expect(result.current.selected).toEqual([0]);
});

test("a join with no room_state for 10 s reconnects", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  await act(() => socket().emit("open", {}));
  await advance(9999);
  expect(socket().reconnect).not.toHaveBeenCalled();
  await advance(1);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
  expect(result.current.reconnecting).toBe(true);
  await act(() => socket().emit("open", {}));
  await server(roomState([]));
  await advance(10_000);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
});

test("a join whose socket closes leaves reconnecting to the socket", async () => {
  await renderHook(() => useRoom("QX7K", "me"));
  await act(() => socket().emit("open", {}));
  await act(() => socket().emit("close", { code: 1006 }));
  await advance(10_000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("a room_state for the account's other device leaves this one's claim in flight", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  const cards = setsOn(deal.board)[0];
  for (const id of cards) await act(() => result.current.tap(id));
  await server({ ...roomState(deal.board), v: 2 });
  expect(result.current).toMatchObject({ pending: 1, selected: cards });
  await server({ result: "ok", seq: 1, type: "claim_result" });
  expect(jest.mocked(Haptics.notificationAsync).mock.calls).toEqual([["success"]]);
  for (const id of cards) await act(() => result.current.tap(id));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
});

test("a claim still times out after a room_state for the account's other device", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  for (const id of setsOn(deal.board)[0]) await act(() => result.current.tap(id));
  await server({ ...roomState(deal.board), v: 2 });
  await advance(5000);
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
});

test("messages that came while the app was suspended go before an overdue timeout", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  for (const id of setsOn(deal.board)[0]) await act(() => result.current.tap(id));
  // The overdue timer fires once, ahead of the waiting reply.
  await act(() => jest.runOnlyPendingTimers());
  await server({ result: "too_slow", seq: 1, type: "claim_result" });
  await advance(10_000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("each device counts its claims from its own start", async () => {
  jest.mocked(Math.random).mockReturnValue(0.5);
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  for (const id of setsOn(deal.board)[0]) await act(() => result.current.tap(id));
  expect(result.current.pending).toBe(500_000_001);
});

test("a same-account socket's matching seq leaves our untaken cards selectable", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const board = Array.from({ length: 12 }, (_, i) => i);
  await server(roomState(board));
  for (const id of [0, 1, 3]) await act(() => result.current.tap(id));

  // Replies go to every socket for the uid, so one could carry our seq.
  await server({ result: "ok", seq: 1, type: "claim_result" });
  await server(
    setTaken(
      "me",
      [6, 7, 8],
      board.filter((c) => ![6, 7, 8].includes(c)),
    ),
  );
  await server({
    lockout_until: Date.now() + 3000,
    result: "invalid",
    seq: 1,
    type: "claim_result",
  });
  await advance(3001);
  for (const id of [0, 1, 3]) {
    expect(result.current.board).toContain(id);
    await act(() => result.current.tap(id));
    await advance(GATHER_MS);
    expect(result.current.selected).toEqual([id]);
    await act(() => result.current.tap(id));
  }
});

test.each([
  ["answered", { lockout_until: 0, result: "too_slow", seq: 1, type: "claim_result" }],
  ["cut off by the game's end", { ...roomState([]), phase: "lobby", v: 2 }],
])("a room claim that was %s never times out", async (_, reply) => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  for (const id of setsOn(deal.board)[0]) await act(() => result.current.tap(id));
  await server(reply);
  await advance(5000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test.each([
  ["its socket is already reconnecting", 1006],
  ["the room ended it", 4404],
])("a room claim does not reconnect when %s", async (_, code) => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server(roomState(deal.board));
  for (const id of setsOn(deal.board)[0]) await act(() => result.current.tap(id));
  await act(() => socket().emit("close", { code }));
  await advance(5000);
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test.each([
  ["ok", [["success"]], null],
  ["invalid", [["error"]], 1],
  ["too_slow", [], null],
  ["locked", [], null],
] as const)(
  "a room claim waits for its ruling: %s decides the set or miss haptic",
  async (ruling, notifications, missN) => {
    const { result } = await renderHook(() => useRoom("QX7K", "me"));
    const { board } = startDeal(seed).state;
    await server(roomState(board));
    const transition = jest.spyOn(React, "startTransition");
    const [a, b] = board;
    const nonSet = [a, b, board.find((id) => id !== a && id !== b && id !== thirdCard(a, b))!];
    const cards = ruling === "ok" ? setsOn(board)[0] : nonSet;
    for (const id of cards) await act(() => result.current.tap(id));
    // Only the server knows whether another player took a card first, so nothing is ruled yet.
    expect(jest.mocked(Haptics.impactAsync).mock.calls).toEqual([["light"], ["light"], ["light"]]);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    // The claim's render queues behind its haptic, as in solo; the taps before it wait to draw.
    expect(transition).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Haptics.impactAsync).mock.invocationCallOrder[2]).toBeLessThan(
      transition.mock.invocationCallOrder[0],
    );
    transition.mockRestore();

    await server({
      lockout_until: Date.now() + 2000,
      result: ruling,
      seq: 1,
      type: "claim_result",
    });
    expect(jest.mocked(Haptics.notificationAsync).mock.calls).toEqual(notifications);
    expect(result.current.lastMiss?.n ?? null).toBe(missN);
  },
);

test("replacement cards accept press-in while taken ghosts are still visible", async () => {
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  const tap = jest.fn();
  const view = await render(<Board cards={deal.board} onPressIn={tap} />);
  await view.rerender(<Board cards={next.board} lastTake={{ cards, n: 1 }} onPressIn={tap} />);
  expect(screen.queryByTestId(`card-${cards[0]}`)).toBeNull();
  expect(screen.getByTestId(`take-card-${cards[0]}`, { includeHiddenElements: true })).toBeTruthy();
  const replacement = next.board.find((id) => !deal.board.includes(id))!;
  await fireEvent(screen.getByTestId(`card-${replacement}`), "pressIn");
  expect(tap).toHaveBeenCalledWith(replacement);
  await advance(350);
  expect(screen.queryByTestId(`take-card-${cards[0]}`, { includeHiddenElements: true })).toBeNull();
});

/** The animated opacity of the view around a card (CardMotion's hold and miss flash). */
function opacityOf(id: number) {
  let node = screen.getByTestId(`card-${id}`).parent;
  while (node && node.props.jestAnimatedStyle?.value.opacity === undefined) node = node.parent;
  return node!.props.jestAnimatedStyle.value.opacity as number;
}

/** Renders the deal, then a take that replaces `cards`; returns each replacement in slot order. */
async function replaceTake(lastTakeN = 1) {
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  const view = await render(<Board cards={deal.board} />);
  await view.rerender(<Board cards={next.board} lastTake={{ cards, n: lastTakeN }} />);
  const replacements = cards.map((id) => next.board[deal.board.indexOf(id)]);
  return { deal, next, replacements, view };
}

test("each replacement stays hidden until its own slot's ghost has faded", async () => {
  const { deal, next, replacements } = await replaceTake();
  for (const id of next.board.filter((id) => deal.board.includes(id)))
    expect(opacityOf(id)).toBe(1);
  // Ghosts are gone at 200, 225 and 250 ms; each card then fades in over 120 ms.
  await play(195);
  for (const id of replacements) expect(opacityOf(id)).toBe(0);
  await play(145);
  expect(opacityOf(replacements[0])).toBe(1);
  expect(opacityOf(replacements[2])).toBeLessThan(1);
  await play(60);
  for (const id of replacements) expect(opacityOf(id)).toBe(1);
});

test("under Reduce Motion a replacement shows once the 120 ms ghost fade ends", async () => {
  mockReduce = true;
  const { replacements } = await replaceTake();
  await play(115);
  for (const id of replacements) expect(opacityOf(id)).toBe(0);
  await play(145);
  for (const id of replacements) expect(opacityOf(id)).toBe(1);
});

test("under Reduce Motion a miss on a card still hidden under a ghost keeps it hidden", async () => {
  mockReduce = true;
  const { deal, next, replacements, view } = await replaceTake();
  const lastTake = { cards: setsOn(deal.board)[0], n: 1 };
  await play(50);
  await view.rerender(
    <Board cards={next.board} lastTake={lastTake} lastMiss={{ cards: replacements, n: 1 }} />,
  );
  await play(30);
  for (const id of replacements) expect(opacityOf(id)).toBe(0);
  await play(400);
  for (const id of replacements) expect(opacityOf(id)).toBe(1);
});

test("another player's take hides nothing once its ghosts are gone, though its name still shows", async () => {
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  const lastTake = { cards, n: 1, by: "them" };
  const view = await render(<Board cards={deal.board} uid="me" />);
  await view.rerender(<Board cards={next.board} lastTake={lastTake} uid="me" takeLabel="Them" />);
  await play(400);
  // Three more cards re-lay out the board while the take is still kept for its name.
  const grown = [...next.board, ...next.deck.slice(0, 3)];
  await view.rerender(<Board cards={grown} lastTake={lastTake} uid="me" takeLabel="Them" />);
  await play(0);
  for (const id of grown.slice(0, next.board.length)) expect(opacityOf(id)).toBe(1);
});

/** Two sets on `board` that share a card. */
function sharingSets(board: number[]) {
  const sets = setsOn(board);
  const [a, b] = sets.flatMap((x) =>
    sets.filter((y) => y !== x && y.some((id) => x.includes(id))).map((y) => [x, y]),
  )[0];
  return { a, b, shared: a.find((id) => b.includes(id))! };
}

test("a newer take's ghost replaces an older ghost in the same spot", async () => {
  const deal = startDeal(seed).state;
  const { a, b, shared } = sharingSets(deal.board);
  const view = await render(<Board cards={deal.board} />);
  await view.rerender(<Board cards={deal.board} lastTake={{ cards: a, n: 1 }} />);
  await play(50);
  await view.rerender(<Board cards={deal.board} lastTake={{ cards: b, n: 2 }} />);
  await play(0);
  expect(
    screen.getAllByTestId(`take-card-${shared}`, { includeHiddenElements: true }),
  ).toHaveLength(1);
  for (const id of a.filter((id) => !b.includes(id)))
    expect(screen.getAllByTestId(`take-card-${id}`, { includeHiddenElements: true })).toHaveLength(
      1,
    );
});

test("an older ghost a newer take replaced stays gone after the newer take's ghosts leave", async () => {
  const deal = startDeal(seed).state;
  const { a, b, shared } = sharingSets(deal.board);
  const view = await render(<Board cards={deal.board} uid="me" />);
  // Another player's take keeps its snapshot 600ms; your own take's goes at 260ms.
  await view.rerender(
    <Board cards={deal.board} uid="me" lastTake={{ cards: a, n: 1, by: "them" }} />,
  );
  await play(50);
  await view.rerender(<Board cards={deal.board} uid="me" lastTake={{ cards: b, n: 2 }} />);
  await play(300);
  expect(
    screen.queryAllByTestId(`take-card-${shared}`, { includeHiddenElements: true }),
  ).toHaveLength(0);
});

test("a fixed board hides a found card under its ghost, then shows it again", async () => {
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const view = await render(<Board cards={deal.board} />);
  await view.rerender(<Board cards={deal.board} lastTake={{ cards, n: 1 }} />);
  await play(0);
  for (const id of cards) expect(opacityOf(id)).toBe(0);
  await play(400);
  for (const id of cards) expect(opacityOf(id)).toBe(1);
});

/** The plain style opacity on the never-flattened view around a card, committed with React's layout. */
function gateOf(id: number) {
  let node = screen.getByTestId(`card-${id}`).parent;
  while (node && !("entering" in node.props)) node = node.parent;
  return StyleSheet.flatten(node!.parent!.props.style)?.opacity ?? 1;
}

test("a card already on the board hides in the same commit that mounts the ghost over it", async () => {
  // A shared-value write reaches the UI thread after the commit, so it alone would leave the card
  // and its ghost drawn together for a frame.
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const view = await render(<Board cards={deal.board} />);
  await play(400);
  await view.rerender(<Board cards={deal.board} lastTake={{ cards, n: 1 }} />);
  for (const id of cards) expect(gateOf(id)).toBe(0);
  for (const id of deal.board.filter((id) => !cards.includes(id))) expect(gateOf(id)).toBe(1);
  await play(400);
  for (const id of cards) {
    expect(gateOf(id)).toBe(1);
    expect(opacityOf(id)).toBe(1);
  }
});

test("a second take keeps the first take's held cards on their own timing", async () => {
  const { next: mid, replacements: added, view } = await replaceTake();
  const second = setsOn(mid.board)[0];
  const last = takeSet(mid, second).state;
  await play(190);
  await view.rerender(<Board cards={last.board} lastTake={{ cards: second, n: 2 }} />);
  // The first take's cards are all back by 370 ms; the second's are still hidden at 185 ms.
  await play(185);
  for (const id of added.filter((id) => !second.includes(id))) expect(opacityOf(id)).toBe(1);
  for (const id of second) expect(opacityOf(last.board[mid.board.indexOf(id)])).toBe(0);
});

test("a take that re-lays out the board hides only the cards that land under its ghosts", async () => {
  const start = startDeal(seed).state;
  const board = [...start.board, ...start.deck.slice(0, 3)];
  const cards = setsOn(board)[0];
  const view = await render(<Board cards={board} />);
  const rest = board.filter((id) => !cards.includes(id));
  await view.rerender(<Board cards={rest} lastTake={{ cards, n: 1 }} />);
  await play(0);
  const hidden = rest.filter((id) => opacityOf(id) === 0);
  expect(hidden.length).toBeGreaterThan(0);
  expect(hidden.length).toBeLessThan(rest.length);
  for (const id of rest) expect([0, 1]).toContain(opacityOf(id));
  await play(400);
  for (const id of rest) expect(opacityOf(id)).toBe(1);
});

test("only the first deal flips in; replacement cards appear without a flip", async () => {
  const deal = startDeal(seed).state;
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state;
  const view = await render(<Board cards={deal.board} />);
  await view.rerender(<Board cards={next.board} lastTake={{ cards, n: 1 }} />);
  // The card's CardMotion wrapper is the nearest ancestor holding an `entering` prop.
  const entering = (id: number) => {
    let node = screen.getByTestId(`card-${id}`).parent;
    while (node && !("entering" in node.props)) node = node.parent;
    return node?.props.entering !== undefined;
  };
  for (const id of next.board) expect(entering(id)).toBe(deal.board.includes(id));
  expect(next.board.filter((id) => !entering(id))).toHaveLength(3);
});

test("the deal flips in 3D, and no view around a card slides on a re-layout", async () => {
  // Sliding cards pass through each other; a layout transition on the flip's view also made iOS
  // draw half of each flipping card and of the HUD.
  const { board } = startDeal(seed).state;
  await render(<Board cards={board} />);
  let node = screen.getByTestId(`card-${board[0]}`).parent;
  while (node && !("entering" in node.props)) node = node.parent;
  const { initialValues } = node!.props.entering.build()({});
  expect(initialValues.transform.flatMap(Object.keys)).toEqual(["perspective", "rotateY"]);
  // The flip's own view sits in one that is never flattened away.
  expect(node!.parent?.type).toBe("View");
  expect(node!.parent?.props.collapsable).toBe(false);
  for (let n = screen.getByTestId(`card-${board[0]}`).parent; n; n = n.parent)
    expect(n.props.layout).toBeUndefined();
});

test("a 378 by 700 area keeps twelve cards in three columns with 10 pt gaps", () => {
  const { cols, cardW } = boardLayout(378, 700, 12);
  expect(cols).toBe(3);
  expect(cols * cardW + (cols - 1) * 10).toBeLessThanOrEqual(378);
});

test("a finished room game is stored at once and notifies subscribers later, even after leaving", async () => {
  jest.setSystemTime(new Date("2026-01-05T12:00:00"));
  const subscriber = await renderHook(() => useGamesVersion());
  const version = subscriber.result.current;
  const { unmount } = await renderHook(() => useRoom("QX7K", "me"));
  await server(roomState(startDeal(seed).state.board));
  const me = {
    misses: 0,
    missedTypes: [],
    rank: 1,
    sets: 1,
    team: null,
    uid: "me",
    username: "me",
  };
  await server({
    breakdown: { early: false, players: [me], teams: null, timeline: [] },
    ratings: null,
    type: "game_over",
    v: 2,
  });
  expect(playedDates()).toContain("2026-01-05");
  expect(subscriber.result.current).toBe(version);
  await unmount();
  expect(subscriber.result.current).toBe(version);
  await advance(99);
  expect(subscriber.result.current).toBe(version);
  await advance(1);
  expect(subscriber.result.current).toBe(version + 1);
  expect(playedDates()).toContain("2026-01-05");
});

test("a tap re-renders only the card it changes", async () => {
  const cards = startDeal(seed).state.board;
  const renders = jest.spyOn(CardModule, "Card");
  const view = await render(<Board cards={cards} onPressIn={() => {}} />);
  expect(renders.mock.calls.length).toBeGreaterThanOrEqual(12);
  renders.mockClear();
  const tap = jest.fn();
  await view.rerender(<Board cards={cards} selected={[cards[4]]} onPressIn={tap} />);
  expect(renders.mock.calls.map(([p]) => p.id)).toEqual([cards[4]]);
  renders.mockRestore();
  // The cards that did not re-render call the newest handler.
  await fireEvent(screen.getByTestId(`card-${cards[0]}`), "touchStart", {
    nativeEvent: { timestamp: performance.now() },
  });
  expect(tap).toHaveBeenCalledWith(cards[0]);
  await view.rerender(<Board cards={cards} selected={[cards[4]]} />);
  for (const id of cards)
    expect(screen.getByTestId(`card-${id}`).props.accessibilityState.disabled).toBe(true);
  await view.rerender(<Board cards={cards} selected={[cards[4]]} onPressIn={tap} />);
  for (const id of cards)
    expect(screen.getByTestId(`card-${id}`).props.accessibilityState.disabled).toBe(false);
});

test("native game chrome restores on the lobby and on a terminal room error", async () => {
  await render(<RoomScreen />);
  const state = {
    board: startDeal(seed).state.board,
    deck_left: 69,
    host: "me",
    lockouts: {},
    scores: {},
    seats: [],
    teams: null,
    type: "room_state",
  };
  await server({ ...state, phase: "game", v: 1 });
  expect(mockScreenOptions.mock.lastCall?.[0]).toMatchObject({
    headerShown: false,
    statusBarHidden: true,
    gestureEnabled: false,
  });
  expect(screen.getByLabelText("Back, leave game")).toBeTruthy();
  await server({ ...state, phase: "lobby", v: 2 });
  expect(mockScreenOptions.mock.lastCall?.[0]).toMatchObject({
    headerShown: true,
    statusBarHidden: false,
    gestureEnabled: true,
  });
  await server({ ...state, phase: "game", v: 3 });
  await act(() => socket().emit("close", { code: 4401 }));
  expect(screen.getByTestId("room-error")).toHaveTextContent("Sign in again to join this room");
  expect(mockScreenOptions.mock.lastCall?.[0]).toMatchObject({
    headerShown: true,
    statusBarHidden: false,
    gestureEnabled: true,
  });
});
