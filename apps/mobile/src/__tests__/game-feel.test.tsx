import { setsOn, startDeal, takeSet, thirdCard } from "@set/core";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import React from "react";
import RoomScreen from "../app/r/[code]";
import { Board, boardLayout } from "../components/Board";
import { useBoardGame } from "../game/useBoardGame";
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
    reconnect = jest.fn();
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
      default: { last: { emit(type: string, e: unknown): void } };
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
const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const seed = "full:ABCDEFGHJKMN";

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  updateSettings({ haptics: true, sounds: false });
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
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
  await server({
    board: next.board,
    by: "bo",
    cards,
    deck_left: next.deck.length,
    scores: { bo: 1 },
    type: "set_taken",
    v: 2,
  });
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
  await server({
    board: next.board,
    by: "bo",
    cards,
    deck_left: next.deck.length,
    scores: { bo: 1 },
    type: "set_taken",
    v: 2,
  });
  await act(() => result.current.tap(cards[0]));
  expect(result.current.selected).toEqual([]);
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  await act(() => result.current.tap(next.board[0]));
  expect(result.current.selected).toEqual([next.board[0]]);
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
    // Each tap's render queues behind its haptic, as in solo.
    expect(transition).toHaveBeenCalledTimes(3);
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

test("a 378 by 700 area keeps twelve cards in three columns with 10 pt gaps", () => {
  const { cols, cardW } = boardLayout(378, 700, 12);
  expect(cols).toBe(3);
  expect(cols * cardW + (cols - 1) * 10).toBeLessThanOrEqual(378);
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
