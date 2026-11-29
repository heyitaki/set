import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import { type ComponentProps } from "react";
import { Dimensions, PixelRatio, StyleSheet } from "react-native";
import { getAnimatedStyle } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Board } from "../components/Board";
import { FoundSets } from "../components/FoundSets";
import { GameHud } from "../components/GameHud";
import { BoardWidthContext } from "../components/GameSurface";
import { Scoreboard } from "../components/Scoreboard";
import * as feedback from "../feedback";
import { getSettings, updateSettings } from "../settings";
import { LIGHT } from "../ui/colors";
import { logoSvg, MARK_ASPECT, MARK_BOX } from "../ui/logoMark";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(), replace: jest.fn() },
}));

let mockReduce = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  useReducedMotion: () => mockReduce,
}));
afterEach(() => {
  mockReduce = false;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const flat = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

const renderHud = (
  top: number,
  props: ComponentProps<typeof GameHud> = { clock: "1:05", deckLeft: 69 },
) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 402, height: 874 },
        insets: { top, bottom: 34, left: 0, right: 0 },
      }}
    >
      <BoardWidthContext.Provider value={{ width: 300, setWidth: jest.fn() }}>
        <GameHud {...props} />
      </BoardWidthContext.Provider>
    </SafeAreaProvider>,
  );

test("a mounted HUD preloads sounds when they are turned on", async () => {
  const settings = getSettings();
  const load = jest.spyOn(feedback, "preloadFeedback");
  updateSettings({ sounds: false });
  const view = await renderHud(62);
  try {
    load.mockClear();
    await act(() => updateSettings({ sounds: true }));
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
    updateSettings(settings);
  }
});

test.each([
  [
    "a Dynamic Island phone, centered on the island inside the inset",
    402,
    62,
    10.3,
    62,
    0,
    138,
    88,
  ],
  ["a notch phone, as a bar under the inset", 390, 47, 47, 91, 45, undefined, undefined],
  ["a home-button phone, as a bar with an 8pt margin", 375, 0, 8, 52, 37.5, undefined, undefined],
  ["a Display Zoomed island phone, as a bar", 375, 61, 61, 105, 37.5, undefined, undefined],
])("the HUD sits on %s", async (_, width, inset, top, height, edge, earWidth, clockWidth) => {
  jest.spyOn(Dimensions, "get").mockReturnValue({ width, height: 874, scale: 3, fontScale: 1 });
  await renderHud(inset);
  const hud = screen.getByTestId("game-hud");
  expect(flat(hud).height).toBe(height);
  for (const slot of ["hud-back-slot", "hud-readout-slot"]) {
    expect(flat(screen.getByTestId(slot)).top).toBeCloseTo(top);
    expect(flat(screen.getByTestId(slot)).height).toBe(44);
    expect(flat(screen.getByTestId(slot)).width).toBe(earWidth);
  }
  expect(flat(screen.getByTestId("hud-back-slot")).left).toBe(edge);
  expect(flat(screen.getByTestId("hud-back-slot")).alignItems).toBe(
    earWidth === undefined ? undefined : "center",
  );
  expect(flat(screen.getByTestId("hud-readout-slot")).right).toBe(edge);
  expect(flat(screen.getByTestId("hud-readout-slot")).alignItems).toBe(
    earWidth === undefined ? "flex-end" : "center",
  );
  expect(flat(screen.getByTestId("game-clock")).maxWidth).toBe(clockWidth);
});

test.each([
  { status: "Found 0 of 5", testID: "game-status" },
  { deckLeft: 69, testID: "deck-left" },
])("the $testID counter under a clock uses HUD secondary label", async ({ testID, ...props }) => {
  await renderHud(62, { clock: "1:05", ...props });
  expect(flat(screen.getByTestId(testID)).color).toBe(LIGHT.hudSecondaryLabel);
});

test.each([
  [69, "69 cards left"],
  [1, "1 card left"],
])(
  "without a clock, deck count %i uses the clock style and an accessible name",
  async (count, label) => {
    await renderHud(62, { clock: null, deckLeft: count });
    expect(flat(screen.getByTestId("deck-left"))).toMatchObject({
      color: LIGHT.label,
      fontSize: 17,
      fontWeight: "600",
    });
    expect(screen.getByLabelText(label)).toBeTruthy();
  },
);

test("Back's accessible name holds its visible text, and it leaves to home with no history", async () => {
  await renderHud(62);
  expect(screen.getByText("Back")).toBeTruthy();
  const back = screen.getByLabelText(/^Back\b.*leave game/i);
  jest.mocked(router.canGoBack).mockReturnValueOnce(true);
  await fireEvent.press(back);
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(router.replace).not.toHaveBeenCalled();
  jest.mocked(router.canGoBack).mockReturnValueOnce(false);
  await fireEvent.press(back);
  expect(router.replace).toHaveBeenCalledWith("/");
});

// A finger that lands within a card's 5pt hitSlop above the top row or below the bottom row is on
// one of these strips; they must hand it to the card. Back keeps its own touches (box-none).
test("the HUD takes touches only on Back, so one beside it reaches the board", async () => {
  await renderHud(62);
  expect(screen.getByTestId("game-hud").props.pointerEvents).toBe("box-none");
  expect(screen.getByTestId("hud-back-slot").props.pointerEvents).toBe("box-none");
  expect(screen.getByTestId("hud-readout-slot").props.pointerEvents).toBe("none");
});

// The bar's row ends on the board's top edge with Back over the first column, so there Back's
// touch area moves up 5pt and the top-left card keeps its reach. An ear ends well above the board.
test.each([
  ["a Dynamic Island phone covers its own row", 402, 62, undefined],
  ["a notch phone sits 5pt above its row", 390, 47, { top: 5, bottom: -5 }],
])("Back's touch area on %s", async (_, width, inset, hitSlop) => {
  jest.spyOn(Dimensions, "get").mockReturnValue({ width, height: 874, scale: 3, fontScale: 1 });
  await renderHud(inset);
  expect(screen.getByLabelText(/^Back\b/).props.hitSlop).toEqual(hitSlop);
});

test("the found-sets strip takes no touches", async () => {
  await render(<FoundSets sets={[[19, 60, 41]]} count={5} />);
  expect(screen.getByTestId("found-sets").props.pointerEvents).toBe("none");
});

const scores = (...n: number[]) => n.map((score, i) => ({ key: `p${i}`, label: `p${i}`, score }));
const weight = (key: string, score: number) =>
  flat(within(screen.getByTestId(`score-${key}`)).getByText(String(score))).fontWeight;

test("the scoreboard sorts by score and bolds only the leaders", async () => {
  await render(<Scoreboard rows={scores(1, 3, 3)} />);
  const ids = screen.getAllByTestId(/^score-p/).map((el) => el.props.testID);
  expect(ids).toEqual(["score-p1", "score-p2", "score-p0"]);
  expect([weight("p1", 3), weight("p2", 3), weight("p0", 1)]).toEqual(["700", "700", "400"]);
  expect(flat(screen.getByText("p1")).color).toBe(LIGHT.hudSecondaryLabel);
});

test("nobody leads a scoreless board", async () => {
  await render(<Scoreboard rows={scores(0, 0)} />);
  expect([weight("p0", 0), weight("p1", 0)]).toEqual(["400", "400"]);
});

test.each([
  ["pops a risen score", false],
  ["fades a risen score in place under Reduce Motion", true],
])("the scoreboard %s", async (_, reduce) => {
  mockReduce = reduce;
  jest.useFakeTimers();
  await render(<Scoreboard rows={scores(0)} />);
  await screen.rerender(<Scoreboard rows={scores(1)} />);
  await act(() => jest.advanceTimersByTime(32));

  // The package types this jest helper as taking and returning nothing.
  const animatedStyle = getAnimatedStyle as unknown as (c: unknown) => Record<string, unknown>;
  const style = animatedStyle(within(screen.getByTestId("score-p0")).getByText("1"));
  if (reduce) {
    expect(style.opacity).toBeLessThan(1);
    expect(style.transform).toBeUndefined();
  } else {
    expect((style.transform as { scale: number }[])[0].scale).toBeGreaterThan(1);
    expect(style.opacity).toBeUndefined();
  }
});

test("the board row leaves a pixel against wrapping but centers on its cards, as take ghosts do", async () => {
  await render(<Board cards={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]} />);
  const row = flat(screen.getByTestId("board")) as { width: number; marginRight: number };
  const cardW = flat(screen.getByTestId("card-0")).width as number;
  const cards = 3 * cardW + 2 * 10;
  expect(row.width).toBeGreaterThan(cards);
  expect(row.width - cards).toBeLessThanOrEqual(1 / PixelRatio.get() + 1e-9);
  expect(row.width + row.marginRight).toBeCloseTo(cards);
});

test("the logo's box holds the whole leaning capsule", () => {
  const [x, y, w, h] = MARK_BOX.split(" ").map(Number);
  expect(w / h).toBe(MARK_ASPECT);
  const [, angle, cx, cy] = logoSvg({ body: "a", eye: "b", face: "c" })
    .match(/rotate\((\S+) (\S+) (\S+)\)/)!
    .map(Number);
  const a = (angle * Math.PI) / 180;

  // The head is a 30-unit circle at (50, 38); its lean sets the mark's left and top extents.
  const headX = cx + (50 - cx) * Math.cos(a) - (38 - cy) * Math.sin(a);
  const headY = cy + (50 - cx) * Math.sin(a) + (38 - cy) * Math.cos(a);
  expect(x).toBeLessThan(headX - 30);
  expect(y).toBeLessThan(headY - 30);

  // The body's right side leans outward as it goes down, so it is widest at the box bottom.
  expect(x + w).toBeGreaterThan(cx + 30 / Math.cos(a) - (y + h - cy) * Math.tan(a));
});
