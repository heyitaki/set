import * as fb from "@react-native-firebase/auth";
import { setsOn, startDeal, thirdCard } from "@set/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import { startAccount } from "../account";
import RoomScreen from "../app/r/[code]";
import { localDate, playedDates } from "../db";
import { GATHER_MS } from "../gather";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ code: "qx7k" }),
}));

// A scriptable stand-in for partysocket: tests play the server's side.
jest.mock("partysocket", () => {
  class FakeSocket {
    static last: FakeSocket;
    listeners: Record<string, ((e: unknown) => void)[]> = {};
    sent: Record<string, unknown>[] = [];
    // As partysocket does, for a socket that is open.
    reconnect = jest.fn(() => this.emit("close", { code: 1000 }));
    close = jest.fn();
    opts: Record<string, unknown>;
    constructor(mockOpts: Record<string, unknown>) {
      this.opts = mockOpts;
      FakeSocket.last = this;
    }
    addEventListener(type: string, fn: (e: unknown) => void) {
      (this.listeners[type] ??= []).push(fn);
    }
    send(data: string) {
      this.sent.push(JSON.parse(data));
    }
    emit(type: string, e: unknown) {
      this.listeners[type]?.forEach((fn) => fn(e));
    }
  }
  return { __esModule: true, default: FakeSocket };
});

type Fake = {
  close: jest.Mock;
  emit(type: string, e: unknown): void;
  opts: { basePath: string; query: () => Promise<Record<string, string>> };
  reconnect: jest.Mock;
  sent: Record<string, unknown>[];
};
const socket = () => (jest.requireMock("partysocket") as { default: { last: Fake } }).default.last;

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

const ME = "me";
const seats = [
  { connected: true, uid: ME, username: "me" },
  { connected: true, uid: "bo", username: "bo" },
];
// The pause signal reads as paused in every room test: the pause cover belongs to solo games only.
jest.mock("../clock", () => ({
  ...jest.requireActual<object>("../clock"),
  useAppActive: () => false,
}));

const board = startDeal("full:ABCDEFGHJKMN").state.board;
const deck_left = 69;

const server = (msg: object) => act(() => socket().emit("message", { data: JSON.stringify(msg) }));

async function inGame() {
  await render(<RoomScreen />);
  await act(() => socket().emit("open", {}));
  await server({
    board,
    deck_left,
    host: ME,
    lockouts: {},
    phase: "game",
    scores: { bo: 0, me: 0 },
    seats,
    teams: null,
    type: "room_state",
    v: 3,
  });
}

const tap = (id: number) => fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
/** Under fake timers: long enough that an accepted tap has drawn its ring. */
const settle = () => act(() => jest.advanceTimersByTime(GATHER_MS));

let stopAccount: () => void;
beforeEach(() => {
  // Claims count up from a random start; 0 makes the first one 1.
  jest.spyOn(Math, "random").mockReturnValue(0);
  global.fetch = (async () => Response.json({ username: "me" })) as unknown as typeof fetch;
  mockAuthState.setUser(ME);
  stopAccount = startAccount();
});
afterEach(() => {
  stopAccount();
  jest.useRealTimers();
  jest.mocked(Math.random).mockRestore();
});

test("a signed-out player gets sign-in pushed over the room, so back returns to it", async () => {
  mockAuthState.setUser(null);
  jest.mocked(router.push).mockClear();
  await render(<RoomScreen />);
  expect(router.push).toHaveBeenCalledWith("/sign-in");
  expect(router.replace).not.toHaveBeenCalled();
  expect(screen.getByText("Sign in to join this room")).toBeTruthy();
});

test("joins with the room's base path, a fresh token, and the local date", async () => {
  await inGame();
  expect(socket().opts.basePath).toBe("rooms/QX7K/ws");
  expect(await socket().opts.query()).toEqual({ token: "token-me" });
  expect(socket().sent[0]).toEqual({ localDate: localDate(new Date()), type: "join" });
});

test("a set_taken that removes a selected card clears the whole selection", async () => {
  jest.useFakeTimers();
  await inGame();
  const [a, b, c] = setsOn(board)[0];
  const keep = board.find((x) => ![a, b, c].includes(x))!;
  await tap(keep);
  await tap(a);
  await settle();
  expect(screen.getByTestId(`card-${keep}`)).toBeSelected();

  const next = board.filter((x) => ![a, b, c].includes(x));
  await server({
    board: next,
    by: "bo",
    cards: [a, b, c],
    deck_left,
    scores: { bo: 1, me: 0 },
    type: "set_taken",
    v: 4,
  });
  expect(screen.getByTestId(`card-${keep}`)).not.toBeSelected();
  expect(screen.queryByTestId(`card-${a}`)).toBeNull();
  expect(screen.getByTestId("score-bo")).toHaveAccessibleName("bo 1");
  expect(socket().reconnect).not.toHaveBeenCalled();
});

test("a too_slow reply shows a toast outside the board and clears the selection", async () => {
  jest.useFakeTimers();
  await inGame();
  const set = setsOn(board)[0];
  for (const id of set) await tap(id);
  expect(socket().sent.at(-1)).toEqual({ cards: set, seq: 1, type: "claim" });
  expect(screen.getByTestId(`card-${set[0]}`)).toBeSelected();

  await server({ result: "too_slow", seq: 1, type: "claim_result" });
  expect(screen.getByTestId("toast")).toHaveTextContent("Too slow");
  expect(within(screen.getByTestId("board")).queryByTestId("toast")).toBeNull();
  expect(screen.getByTestId(`card-${set[0]}`)).not.toBeSelected();
  // No penalty: the board takes taps again at once.
  expect(screen.queryByTestId("lockout-overlay")).toBeNull();
  await act(() => jest.advanceTimersByTime(1600));
  expect(screen.queryByTestId("toast")).toBeNull();
});

test("an invalid reply locks the board for 3 s", async () => {
  await inGame();
  const [a, b] = board;
  const c = board.find((x) => x !== a && x !== b && x !== thirdCard(a, b))!;
  for (const id of [a, b, c]) await tap(id);
  await server({
    lockout_until: Date.now() + 3000,
    result: "invalid",
    seq: 1,
    type: "claim_result",
  });
  expect(screen.getByTestId("lockout-overlay")).toHaveTextContent("3");
});

test("close codes 4404 and 4409 show their messages and stop reconnecting", async () => {
  await render(<RoomScreen />);
  const { shouldReconnectOnClose } = socket().opts as unknown as {
    shouldReconnectOnClose: (e: { code: number }) => boolean;
  };
  expect(shouldReconnectOnClose({ code: 4404 })).toBe(false);
  expect(shouldReconnectOnClose({ code: 4409 })).toBe(false);
  expect(shouldReconnectOnClose({ code: 1006 })).toBe(true);
  await act(() => socket().emit("close", { code: 4404 }));
  expect(screen.getByTestId("room-error")).toHaveTextContent("No room with that code");

  await render(<RoomScreen />);
  await act(() => socket().emit("close", { code: 4409 }));
  expect(screen.getByTestId("room-error")).toHaveTextContent("Room is full");
});

test("a dropped connection shows Reconnecting and freezes the board until room_state", async () => {
  jest.useFakeTimers();
  await inGame();
  await act(() => socket().emit("close", { code: 1006 }));
  expect(screen.getByTestId("reconnecting")).toBeTruthy();
  await tap(board[0]);
  await settle();
  expect(screen.getByTestId(`card-${board[0]}`)).not.toBeSelected();

  await act(() => socket().emit("open", {}));
  // The player_update sent before the snapshot is ignored, not taken as a gap.
  await server({ host: ME, seats, teams: null, type: "player_update", v: 9 });
  expect(socket().reconnect).not.toHaveBeenCalled();
  await server({
    board,
    deck_left,
    host: ME,
    lockouts: {},
    phase: "game",
    scores: {},
    seats,
    teams: null,
    type: "room_state",
    v: 9,
  });
  expect(screen.queryByTestId("reconnecting")).toBeNull();
  await tap(board[0]);
  await settle();
  expect(screen.getByTestId(`card-${board[0]}`)).toBeSelected();
});

test("a room_state that drops a pending claim clears its selection", async () => {
  await inGame();
  const set = setsOn(board)[0];
  for (const id of set) await tap(id);
  // The reply was lost with the old connection; the snapshot replaces it.
  await act(() => socket().emit("close", { code: 1006 }));
  await act(() => socket().emit("open", {}));
  await server({
    board,
    deck_left,
    host: ME,
    lockouts: {},
    phase: "game",
    scores: {},
    seats,
    teams: null,
    type: "room_state",
    v: 9,
  });
  for (const id of set) expect(screen.getByTestId(`card-${id}`)).not.toBeSelected();
  for (const id of set) await tap(id);
  expect(socket().sent.at(-1)).toEqual({ cards: set, seq: 2, type: "claim" });
});

test("a gap in v reconnects for a fresh room_state", async () => {
  await inGame();
  await server({ host: ME, seats, teams: null, type: "player_update", v: 5 });
  expect(socket().reconnect).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("reconnecting")).toBeTruthy();
});

test("game_over shows the breakdown, writes the local game row, and the host can rematch", async () => {
  await inGame();
  const set = setsOn(board)[0];
  await server({
    breakdown: {
      early: false,
      players: [
        { misses: 0, missedTypes: [15], rank: 1, sets: 1, team: null, uid: ME, username: "me" },
        { misses: 2, missedTypes: [], rank: 2, sets: 0, team: null, uid: "bo", username: "bo" },
      ],
      teams: null,
      timeline: [{ by: ME, cards: set, t: 4200 }],
    },
    ratings: { bo: { after: 1, before: 2 }, me: { after: 4, before: 2 } },
    type: "game_over",
    v: 4,
  });
  await server({
    board: [],
    deck_left: 0,
    host: ME,
    lockouts: {},
    phase: "lobby",
    scores: {},
    seats,
    teams: null,
    type: "room_state",
    v: 5,
  });

  const standing = screen.getByTestId(`result-${ME}`);
  expect(standing).toHaveTextContent("1.me1 set, 0 missesRating 2 → 4");
  expect(standing).toHaveAccessibleName("1. me, 1 set, 0 misses, Rating 2 → 4");
  expect(screen.getByTestId("result-bo")).toHaveTextContent("2.bo0 sets, 2 missesRating 2 → 1");
  expect(screen.getByTestId("post-game")).toHaveTextContent(/All four differ/);
  expect(screen.getByTestId(`timeline-card-${set[0]}`)).toBeTruthy();
  expect(playedDates()).toContain(localDate(new Date()));

  await fireEvent.press(screen.getByTestId("rematch"));
  expect(socket().sent.at(-1)).toEqual({ type: "rematch" });
  await fireEvent.press(screen.getByTestId("dismiss-post-game"));
  expect(screen.queryByTestId("post-game")).toBeNull();
  expect(screen.getByTestId("room-code")).toHaveTextContent("QX7K");
});

test("the invite picker leaves out friends already seated and marks the chosen ones", async () => {
  global.fetch = (async (url: string) =>
    url.endsWith("/friends")
      ? Response.json({
          friends: [
            { uid: "bo", username: "bo" },
            { uid: "cy", username: "cy" },
          ],
        })
      : Response.json({ username: "me" })) as unknown as typeof fetch;
  await render(<RoomScreen />);
  await act(() => socket().emit("open", {}));
  await server({
    board: [],
    deck_left: 0,
    host: ME,
    lockouts: {},
    phase: "lobby",
    scores: {},
    seats,
    teams: null,
    type: "room_state",
    v: 1,
  });

  await fireEvent.press(screen.getByTestId("invite-friends"));
  expect(await screen.findByText("Choose friends to invite")).toBeTruthy();
  expect(screen.queryByTestId("pick-bo")).toBeNull();
  const cy = screen.getByTestId("pick-cy");
  expect(cy).not.toBeChecked();
  await fireEvent.press(cy);
  expect(cy).toBeChecked();
});

test("a room game shows the cards left, following takes, and no clock", async () => {
  await inGame();
  expect(screen.queryByTestId("game-clock")).toBeNull();
  expect(screen.getByTestId("deck-left")).toHaveTextContent("69");
  const cards = setsOn(board)[0];
  await server({
    board: board.filter((c) => !cards.includes(c)),
    by: "bo",
    cards,
    deck_left: 66,
    scores: { bo: 1, me: 0 },
    type: "set_taken",
    v: 4,
  });
  expect(screen.getByTestId("deck-left")).toHaveTextContent("66");
});

test("a room shows no pause cover while the app is not active", async () => {
  await inGame();
  expect(screen.getByTestId("board")).toBeTruthy();
  expect(screen.queryByTestId("pause-cover")).toBeNull();
});

test("three cards touched at once send one claim holding all three", async () => {
  jest.useFakeTimers();
  await inGame();
  const set = setsOn(board)[0];
  // One native event: a dispatch per card, each carrying every touch, with no render between them.
  const changedTouches = set.map((_, identifier) => ({ identifier, timestamp: 1000 }));
  const nativeEvent = { changedTouches, timestamp: 1000, touches: changedTouches };
  const starts = set.map((id) => screen.getByTestId(`card-${id}`).props.onTouchStart);
  await act(() => starts.forEach((start) => start({ nativeEvent })));
  const claims = socket().sent.filter((m) => m.type === "claim");
  expect(claims).toEqual([{ cards: set, seq: 1, type: "claim" }]);
  for (const id of set) expect(screen.getByTestId(`card-${id}`)).toBeSelected();
  // A fourth finger while the claim is in flight changes nothing, and a retry once the claim is
  // answered counts at once: the ignored touch did not start the card's re-press window.
  const other = board.find((c) => !set.includes(c))!;
  const touchOther = (timestamp: number) =>
    fireEvent(screen.getByTestId(`card-${other}`), "touchStart", { nativeEvent: { timestamp } });
  await touchOther(2000);
  await settle();
  expect(screen.getByTestId(`card-${other}`)).not.toBeSelected();
  await server({ result: "too_slow", seq: 1, type: "claim_result" });
  await touchOther(2050);
  await settle();
  expect(screen.getByTestId(`card-${other}`)).toBeSelected();
});

test("cards touched a few frames apart show no ring until the third draws all three", async () => {
  jest.useFakeTimers();
  await inGame();
  const set = setsOn(board)[0];
  const touch = (id: number) =>
    fireEvent(screen.getByTestId(`card-${id}`), "touchStart", {
      nativeEvent: { timestamp: performance.now() },
    });
  await touch(set[0]);
  await act(() => jest.advanceTimersByTime(GATHER_MS - 10));
  await touch(set[1]);
  // A render the server causes meanwhile draws neither ring early.
  const renamed = [seats[0], { ...seats[1], username: "bobo" }];
  await server({ host: ME, seats: renamed, teams: null, type: "player_update", v: 4 });
  expect(screen.getByTestId("score-bo")).toHaveTextContent(/bobo/);
  await act(() => jest.advanceTimersByTime(GATHER_MS - 10));
  for (const id of set) expect(screen.getByTestId(`card-${id}`)).not.toBeSelected();
  await touch(set[2]);
  for (const id of set) expect(screen.getByTestId(`card-${id}`)).toBeSelected();
});
