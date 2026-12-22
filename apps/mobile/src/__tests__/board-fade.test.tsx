import { findAllBoard, setsOn, startDeal, takeSet } from "@set/core";
import { act, render, screen, within } from "@testing-library/react-native";
import { Board } from "../components/Board";
import * as CardModule from "../components/Card";

const { board } = findAllBoard("findall:E2EAAAAAAAAA");
const cards = setsOn(board)[0];
const take = { cards, n: 1 };
const [shared, untouched] = cards;
const other = board.find((id) => !cards.includes(id))!;

let mockReduce = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  useReducedMotion: () => mockReduce,
}));

beforeEach(() => {
  mockReduce = false;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

async function play(ms: number) {
  for (let t = 0; t < ms; t += 5) await act(async () => jest.advanceTimersByTime(5));
}

function ghost(id: number) {
  return screen.queryByTestId(`take-card-${id}`, { includeHiddenElements: true });
}

// The button remains visible even when its card face is transparent.
function face(id: number, replacement = false) {
  const button = screen.getByTestId(`card-${id}`);
  const symbol = within(button).getAllByTestId("card-symbol", { includeHiddenElements: true })[0];
  if (!replacement) expect(symbol).toBeVisible();
  let view = symbol.parent;
  while (view && view.props.jestAnimatedStyle?.value.opacity === undefined) view = view.parent;
  return view!.props.jestAnimatedStyle.value as {
    opacity: number;
    transform: { translateX: number }[];
  };
}

async function foundSet() {
  const press = jest.fn();
  const view = await render(<Board cards={board} onPressIn={press} />);
  await act(() => jest.advanceTimersByTime(500));
  const props = { cards: board, lastTake: take, onPressIn: press };
  await view.rerender(<Board {...props} />);
  return { view, props };
}

test("the selected card is visible with its neighbor before its old take finishes", async () => {
  const { view, props } = await foundSet();
  await play(150);
  expect(ghost(shared)).toBeTruthy();
  await view.rerender(<Board {...props} selected={[shared, other]} />);
  expect(ghost(shared)).toBeNull();
  expect(ghost(untouched)).toBeTruthy();
  for (const id of [shared, other]) expect(face(id).opacity).toBe(1);
  await play(300);
  expect(face(shared).opacity).toBe(1);
  expect(screen.getByTestId(`card-${shared}`).props.accessibilityState.selected).toBe(true);
});

test("interrupting a fade resets the face just once and keeps the same accessible button", async () => {
  const { view, props } = await foundSet();
  await play(150);
  const button = screen.getByTestId(`card-${shared}`);
  const symbol = () =>
    within(button).getAllByTestId("card-symbol", { includeHiddenElements: true })[0];
  const old = symbol();
  await view.rerender(<Board {...props} selected={[shared]} />);
  expect(screen.getByTestId(`card-${shared}`)).toBe(button);
  expect(symbol()).not.toBe(old);
  expect(face(shared).opacity).toBe(1);
  const visible = symbol();
  await play(85);
  await view.rerender(<Board {...props} />);
  expect(symbol()).toBe(visible);
  await play(300);
  await view.rerender(<Board {...props} selected={[shared]} />);
  expect(symbol()).toBe(visible);
});

test("selecting after the fade has finished reuses the mounted face", async () => {
  const { view, props } = await foundSet();
  await play(400);
  const symbol = () =>
    within(screen.getByTestId(`card-${shared}`)).getAllByTestId("card-symbol")[0];
  const visible = symbol();
  await view.rerender(<Board {...props} selected={[shared]} />);
  expect(symbol()).toBe(visible);
});

test("deselecting does not bring back the old take", async () => {
  const { view, props } = await foundSet();
  await play(95);
  await view.rerender(<Board {...props} selected={[shared]} />);
  await play(85);
  await view.rerender(<Board {...props} />);
  expect(ghost(shared)).toBeNull();
  expect(ghost(untouched)).toBeTruthy();
  expect(face(shared).opacity).toBe(1);
});

test("selecting a found card during its return finishes its fade immediately", async () => {
  const { view, props } = await foundSet();
  await play(280);
  expect(ghost(shared)).toBeNull();
  expect(face(shared).opacity).toBeLessThan(1);
  await view.rerender(<Board {...props} selected={[shared]} />);
  expect(face(shared).opacity).toBe(1);
});

// The gap between claims runs from touch-down. A late render can still be animating take one.
test.each([
  [150, "selection"],
  [280, "selection"],
  [150, "miss"],
  [280, "miss"],
] as const)("at %i ms an older take cannot hide a new %s", async (ms, feedback) => {
  const { view, props } = await foundSet();
  await play(ms);
  const next = setsOn(board).find((set) => set.every((id) => !cards.includes(id) && id !== other))!;
  const later = { ...props, lastTake: { cards: next, n: 2 } };
  await view.rerender(<Board {...later} />);
  const response =
    feedback === "selection"
      ? { selected: [shared] }
      : { lastMiss: { cards: [shared, untouched, other], n: 1 } };
  await view.rerender(<Board {...later} {...response} />);
  expect(ghost(next[0])).toBeTruthy();
  expect(ghost(shared)).toBeNull();
  expect(face(shared).opacity).toBe(1);
});

test.each(["copy", "clear"])(
  "a %s of the last miss does not suppress future takes",
  async (action) => {
    const press = jest.fn();
    const view = await render(<Board cards={board} onPressIn={press} />);
    const miss = { cards: [shared, untouched, other], n: 1 };
    await view.rerender(<Board cards={board} lastMiss={miss} onPressIn={press} />);
    await play(50);
    const props = {
      cards: board,
      lastMiss: action === "copy" ? { ...miss } : null,
      onPressIn: press,
    };
    await view.rerender(<Board {...props} />);
    await play(300);
    await view.rerender(<Board {...props} lastTake={take} />);
    expect(ghost(shared)).toBeTruthy();
  },
);

test.each([false, true])(
  "a miss starts on all three faces together with Reduce Motion %s",
  async (reduce) => {
    mockReduce = reduce;
    const { view, props } = await foundSet();
    await play(95);
    const missed = [shared, ...board.filter((id) => !cards.includes(id)).slice(0, 2)];
    await view.rerender(<Board {...props} lastMiss={{ cards: missed, n: 1 }} />);
    expect(ghost(shared)).toBeNull();
    expect(ghost(untouched)).toBeTruthy();
    await play(35);
    const first = face(shared);
    expect(first.opacity).toBeGreaterThan(0);
    if (reduce) {
      expect(first.opacity).toBeLessThan(1);
      expect(first.transform[0].translateX).toBe(0);
    } else {
      expect(first.opacity).toBe(1);
      expect(first.transform[0].translateX).not.toBe(0);
    }
    for (const id of missed.slice(1)) expect(face(id)).toEqual(first);
  },
);

test("a take and the next selection can reach the board in the same render", async () => {
  const press = jest.fn();
  const view = await render(<Board cards={board} onPressIn={press} />);
  const renders = jest.spyOn(CardModule, "Card");
  try {
    await view.rerender(
      <Board cards={board} lastTake={take} selected={[shared]} onPressIn={press} />,
    );
    const copies = renders.mock.calls.map(([p]) => p.testID);
    expect(copies).toContain(`take-card-${untouched}`);
    expect(copies).not.toContain(`take-card-${shared}`);
    expect(ghost(shared)).toBeNull();
    expect(ghost(untouched)).toBeTruthy();
    expect(face(shared).opacity).toBe(1);
  } finally {
    renders.mockRestore();
  }
});

test.each([150, 280])(
  "a replacement selected at %i ms still waits for the other card and fades in",
  async (when) => {
    const deal = startDeal("full:ABCDEFGHJKMN").state;
    const taken = setsOn(deal.board)[0];
    const next = takeSet(deal, taken).state.board;
    const id = next[deal.board.indexOf(taken[0])];
    const press = jest.fn();
    const view = await render(<Board cards={deal.board} onPressIn={press} />);
    const props = { cards: next, lastTake: { cards: taken, n: 1 }, onPressIn: press };
    await view.rerender(<Board {...props} />);
    await play(when);
    await view.rerender(<Board {...props} selected={[id]} />);
    if (when < 200) {
      expect(ghost(taken[0])).toBeTruthy();
      expect(face(id, true).opacity).toBe(0);
    }
    await play(285 - when);
    expect(face(id, true).opacity).toBeGreaterThan(0);
    expect(face(id, true).opacity).toBeLessThan(1);
    await play(100);
    expect(face(id, true).opacity).toBe(1);
  },
);
