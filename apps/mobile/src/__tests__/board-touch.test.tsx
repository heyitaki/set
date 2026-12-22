import { findAllBoard, setsOn, startDeal, takeSet } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Board } from "../components/Board";
import * as CardModule from "../components/Card";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

test.each([0, 3])("a room take moves the target under an ignored press on %i", async (id) => {
  const board = Array.from({ length: 15 }, (_, i) => i);
  const cards = [0, 1, 2];
  const next = board.slice(3);
  const press = jest.fn(() => false);
  const view = await render(<Board cards={board} onPressIn={press} />);
  const touch = (card: number, timestamp: number) =>
    fireEvent(screen.getByTestId(`card-${card}`), "touchStart", {
      nativeEvent: { timestamp, pageX: 210, pageY: 90 },
    });
  await touch(id, 500);
  await touch(id, 505);
  expect(press).toHaveBeenCalledTimes(2);
  await view.rerender(<Board cards={next} lastTake={{ cards, n: 1 }} onPressIn={press} />);
  press.mockReturnValue(true);
  await touch(next[2], 515);
  expect(press).toHaveBeenCalledTimes(2);
});

test("a take leaves unaffected board cards memoized", async () => {
  const board = findAllBoard("findall:ABCDEFGHJKMN").board;
  const cards = setsOn(board)[0];
  const press = jest.fn();
  const view = await render(<Board cards={board} onPressIn={press} />);
  const renders = jest.spyOn(CardModule, "Card");
  try {
    await view.rerender(<Board cards={board} lastTake={{ cards, n: 1 }} onPressIn={press} />);
    expect(renders.mock.calls.some(([p]) => p.id === cards[0] && !p.testID)).toBe(true);
    expect(renders.mock.calls.filter(([p]) => !cards.includes(p.id))).toHaveLength(0);
  } finally {
    renders.mockRestore();
  }
});

test.each(["disabled", "two points", "late target"])(
  "a contact cannot transfer to another card during a take (%s)",
  async (scenario) => {
    const board = Array.from({ length: 15 }, (_, i) => i);
    const cards = [0, 1, 2];
    const next = board.slice(3);
    const press = jest.fn();
    const view = await render(
      <Board cards={board} onPressIn={press} disabled={scenario === "disabled"} />,
    );
    const touch = (id: number, timestamp: number, pageX: number) =>
      fireEvent(screen.getByTestId(`card-${id}`), "touchStart", {
        nativeEvent: { timestamp, pageX, pageY: 90 },
      });
    if (scenario !== "late target") await touch(0, 500, 120);
    if (scenario === "two points") await touch(0, 505, 170);
    if (scenario === "disabled") expect(press).not.toHaveBeenCalled();
    await view.rerender(<Board cards={next} lastTake={{ cards, n: 1 }} onPressIn={press} />);
    if (scenario === "late target") await touch(3, 510, 120);
    press.mockClear();
    await touch(5, 515, 120);
    expect(press).not.toHaveBeenCalled();
  },
);

test("a flicker on a replacement does not start a second claim", async () => {
  const deal = startDeal("full:ABCDEFGHJKMN").state;
  const cards = setsOn(deal.board)[0];
  const next = takeSet(deal, cards).state.board;
  const press = jest.fn();
  const view = await render(<Board cards={deal.board} onPressIn={press} />);
  const touch = (id: number, timestamp: number) =>
    fireEvent(screen.getByTestId(`card-${id}`), "touchStart", {
      nativeEvent: { timestamp, pageX: 120, pageY: 200 },
    });
  const changedTouches = cards.map((_, i) => ({
    identifier: i,
    timestamp: 500,
    pageX: 320 - i * 100,
    pageY: 200,
  }));
  for (const [i, id] of cards.entries())
    await fireEvent(screen.getByTestId(`card-${id}`), "touchStart", {
      nativeEvent: { ...changedTouches[0], changedTouches, targetTouches: [changedTouches[i]] },
    });
  await view.rerender(<Board cards={next} lastTake={{ cards, n: 1 }} onPressIn={press} />);
  const replacement = next[deal.board.indexOf(cards[2])];
  await touch(replacement, 510);
  expect(press).toHaveBeenCalledTimes(3);
  await touch(replacement, 650);
  expect(press.mock.calls).toEqual([...cards, replacement].map((id) => [id]));
});

test("a shrinking board ignores a flicker at the old point, not a new tap at the same index", async () => {
  const board = Array.from({ length: 15 }, (_, i) => i);
  const cards = [3, 4, 5];
  const next = board.filter((id) => !cards.includes(id));
  const press = jest.fn();
  const view = await render(<Board cards={board} onPressIn={press} />);
  const touch = (id: number, timestamp: number, pageX: number, pageY: number) =>
    fireEvent(screen.getByTestId(`card-${id}`), "touchStart", {
      nativeEvent: { timestamp, pageX, pageY },
    });
  await touch(3, 500, 320, 100);
  await view.rerender(<Board cards={next} lastTake={{ cards, n: 1 }} onPressIn={press} />);
  await touch(2, 510, 321, 100);
  await touch(next[3], 510, 60, 280);
  expect(press.mock.calls).toEqual([[3], [next[3]]]);
});

test("a room keeps the same accessible button while input is disabled", async () => {
  const cards = startDeal("full:ABCDEFGHJKMN").state.board;
  const press = jest.fn();
  const view = await render(<Board cards={cards} onPressIn={press} />);
  const button = () => screen.getByTestId(`card-${cards[0]}`);
  const first = button();
  await view.rerender(<Board cards={cards} onPressIn={press} disabled />);
  expect(button()).toBe(first);
  expect(button()).toBeDisabled();
  await fireEvent(button(), "touchStart", { nativeEvent: { timestamp: 500 } });
  expect(press).not.toHaveBeenCalled();
  expect(button().props.onAccessibilityTap).toBeUndefined();
  await view.rerender(<Board cards={cards} onPressIn={press} />);
  expect(button()).toBe(first);
  await fireEvent(button(), "accessibilityTap");
  expect(press.mock.calls).toEqual([[cards[0]]]);
});

test.each(["findall", "full"])(
  "%s keeps the current card tappable under a fading take",
  async (mode) => {
    const deal = startDeal("full:ABCDEFGHJKMN").state;
    const board = mode === "findall" ? findAllBoard("findall:ABCDEFGHJKMN").board : deal.board;
    const cards = setsOn(board)[0];
    const next = mode === "findall" ? board : takeSet(deal, cards).state.board;
    const press = jest.fn();
    const view = await render(<Board cards={board} onPressIn={press} />);
    await act(() => jest.advanceTimersByTime(500));
    await view.rerender(<Board cards={next} lastTake={{ cards, n: 1 }} onPressIn={press} />);
    await act(() => jest.advanceTimersByTime(150));
    expect(
      screen.getByTestId(`take-card-${cards[0]}`, { includeHiddenElements: true }),
    ).toBeTruthy();

    const current = cards.map((id) => next[board.indexOf(id)]);
    for (const id of current) {
      const target = screen.getByTestId(`card-${id}`);

      // iOS skips a transparent ancestor and its children. A synthetic press alone misses that.
      expect(target).toBeVisible();
      await fireEvent(target, "touchStart", { nativeEvent: { timestamp: 650 } });
      await fireEvent(target, "touchStart", { nativeEvent: { timestamp: 660 } });
    }
    expect(press.mock.calls).toEqual(current.map((id) => [id]));
  },
);
