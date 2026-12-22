import { startDeal, takeSet } from "@set/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Board } from "../components/Board";

const deal = startDeal("full:AAAAAAAA7CAA").state;
const cards = [8, 14, 20];
const next = takeSet(deal, cards).state.board;
const old = deal.board[7];
const shifted = next[7];

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

function point(target: number, timestamp: number, pageX: number, identifier = 0) {
  return { target, timestamp, pageX, pageY: 440, identifier };
}

async function start(
  id: number,
  changedTouches: ReturnType<typeof point>[],
  touches = changedTouches,
) {
  const button = screen.getByTestId(`card-${id}`);
  expect(within(button).getAllByTestId("card-symbol")[0]).toBeVisible();
  const targetTouches = touches.filter((p) => p.target === id);
  await fireEvent(button, "touchStart", {
    nativeEvent: { ...changedTouches[0], changedTouches, targetTouches, touches },
  });
}

async function touch(id: number, timestamp: number, ...points: number[]) {
  const changedTouches = points.map((x, i) => point(id, timestamp, x, i));
  await start(id, changedTouches);
  await fireEvent(screen.getByTestId(`card-${id}`), "touchEnd", {
    nativeEvent: { ...changedTouches[0], changedTouches, touches: [], targetTouches: [] },
  });
}

async function shrink(held = false) {
  const press = jest.fn(() => false);
  const view = await render(<Board cards={deal.board} onPressIn={press} />);
  await fireEvent(screen.getByTestId("board").parent!, "layout", {
    nativeEvent: { layout: { width: 378, height: 800 } },
  });
  await act(() => jest.advanceTimersByTime(500));

  // In the middle column, the new third row overlaps the old one below the taken cards.
  if (held) await start(old, [point(old, 500, 167)]);
  else await touch(old, 500, 167);
  await view.rerender(
    <Board cards={next} lastTake={{ cards, n: 1, by: "other" }} onPressIn={press} />,
  );
  press.mockReturnValue(true);
  press.mockClear();
  return press;
}

test.each([true, false])(
  "a shifted card accepts just the fresh press (return first: %s)",
  async (returnFirst) => {
    const press = await shrink();
    await touch(shifted, 510, returnFirst ? 167 : 212);
    expect(press).toHaveBeenCalledTimes(returnFirst ? 0 : 1);
    await touch(shifted, 550, returnFirst ? 212 : 167);
    expect(press.mock.calls).toEqual([[shifted]]);
    await touch(shifted, 575, 215);
    expect(press).toHaveBeenCalledTimes(1);
  },
);

test.each([
  [167, 212],
  [212, 167],
])("a returning point cannot veto a simultaneous press at %i and %i", async (a, b) => {
  const press = await shrink();
  await touch(shifted, 510, a, b);
  expect(press.mock.calls).toEqual([[shifted]]);
});

test("a continuing flicker stays suppressed at its point until a full quiet window", async () => {
  const press = await shrink();
  await touch(shifted, 510, 167);
  await touch(shifted, 585, 168);
  expect(press).not.toHaveBeenCalled();
  await touch(shifted, 665, 167);
  expect(press.mock.calls).toEqual([[shifted]]);
});

test.each(["earlier", "first", "last"])(
  "a recycled identifier (%s) cannot revive an old contact",
  async (order) => {
    const press = await shrink();
    const fresh = point(old, order === "earlier" ? 505 : 510, 60);
    const returning = point(shifted, 510, 167, 1);
    const both = [fresh, returning];
    if (order === "earlier") {
      await start(old, [fresh]);
      await start(shifted, [returning], both);
    } else {
      for (const id of order === "first" ? [old, shifted] : [shifted, old]) await start(id, both);
    }
    expect(press.mock.calls).toEqual([[old]]);
  },
);

test("a finger still down after moving leaves its old point open to another finger", async () => {
  const press = await shrink(true);
  const fresh = point(shifted, 510, 167, 1);
  await start(shifted, [fresh], [point(old, 505, 60), fresh]);
  expect(press.mock.calls).toEqual([[shifted]]);
});

test("a touch outside the board can reuse a lifted finger's identifier", async () => {
  const press = await shrink();
  const returning = point(shifted, 510, 167, 1);
  await start(shifted, [returning], [point(100, 505, 5), returning]);
  expect(press).not.toHaveBeenCalled();
});
