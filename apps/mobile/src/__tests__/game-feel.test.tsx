import { setsOn, startDeal, takeSet, thirdCard } from "@set/core";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import * as Audio from "expo-audio";
import * as Haptics from "expo-haptics";
import React from "react";
import RoomScreen from "../app/r/[code]";
import { Board, boardLayout } from "../components/Board";
import { feedback, preloadFeedback } from "../feedback";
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
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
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

test("a set fires a heavy impact and the success pattern at once, with no timers", () => {
  feedback.set();
  expect(jest.mocked(Haptics.impactAsync).mock.calls).toEqual([
    [Haptics.ImpactFeedbackStyle.Heavy],
  ]);
  expect(jest.mocked(Haptics.notificationAsync).mock.calls).toEqual([
    [Haptics.NotificationFeedbackType.Success],
  ]);
  expect(jest.getTimerCount()).toBe(0);

  jest.clearAllMocks();
  updateSettings({ haptics: false });
  feedback.set();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  expect(Haptics.notificationAsync).not.toHaveBeenCalled();
});

type MockPlayer = { addListener: jest.Mock; play: jest.Mock; seekTo: jest.Mock };

test("feedback preloads every voice and an ambient session once, and replays a voice without a seek", async () => {
  const create = jest.spyOn(Audio, "createAudioPlayer");
  preloadFeedback();
  preloadFeedback();
  expect(Audio.setAudioModeAsync).toHaveBeenCalledTimes(1);
  expect(Audio.setAudioModeAsync).toHaveBeenCalledWith({
    interruptionMode: "mixWithOthers",
    playsInSilentMode: false,
  });
  expect(create).toHaveBeenCalledTimes(6);
  const players = create.mock.results.map((r) => r.value as MockPlayer);
  feedback.set();
  feedback.miss();
  for (const player of players) expect(player.play).not.toHaveBeenCalled();

  updateSettings({ sounds: true, haptics: false });
  feedback.miss();
  feedback.set();
  // The miss pool loads first; each sound starts one voice, synchronously.
  const [missA, , , setA, setB] = players;
  expect(missA.play).toHaveBeenCalledTimes(1);
  expect(setA.play).toHaveBeenCalledTimes(1);
  feedback.set();
  expect(setB.play).toHaveBeenCalledTimes(1);

  // A finished chime rewinds at once, so its next play starts with no seek on the claim's path.
  const onStatus = setA.addListener.mock.calls[0][1] as (s: object) => void;
  onStatus({ didJustFinish: true });
  await act(async () => {});
  expect(setA.seekTo).toHaveBeenCalledTimes(1);
  feedback.set();
  expect(setA.play).toHaveBeenCalledTimes(2);
  expect(setA.seekTo).toHaveBeenCalledTimes(1);
  create.mockRestore();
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
  expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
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
  await server({
    board: deal.board,
    deck_left: deal.deck.length,
    host: "me",
    lockouts: {},
    phase: "game",
    scores: {},
    seats: [],
    teams: null,
    type: "room_state",
    v: 1,
  });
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

test("a room miss buzzes on the third tap, before the server answers, and only once", async () => {
  const { result } = await renderHook(() => useRoom("QX7K", "me"));
  const deal = startDeal(seed).state;
  await server({
    board: deal.board,
    deck_left: deal.deck.length,
    host: "me",
    lockouts: {},
    phase: "game",
    scores: {},
    seats: [],
    teams: null,
    type: "room_state",
    v: 1,
  });
  const [a, b] = deal.board;
  const c = deal.board.find((id) => id !== a && id !== b && id !== thirdCard(a, b))!;
  await act(() => result.current.tap(a));
  await act(() => result.current.tap(b));
  jest.mocked(Haptics.impactAsync).mockClear();
  await act(() => result.current.tap(c));
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
  await server({ result: "invalid", seq: 1, type: "claim_result" });
  expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  expect(result.current.lastMiss).toEqual({ cards: [a, b, c], n: 1 });
});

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
