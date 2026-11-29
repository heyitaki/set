import { attrsOf } from "@set/core";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { processColor } from "react-native";
import { boardLayout } from "../components/Board";
import { CARD_GAP, CARD_RATIO, Card } from "../components/Card";
import { bold } from "../themes/bold";
import { classic } from "../themes/classic";

const ALL_IDS = Array.from({ length: 81 }, (_, i) => i);

describe.each([
  ["classic", classic],
  ["bold", bold],
])("%s theme", (_name, theme) => {
  test.each(ALL_IDS)("card %i renders its count, shape, color, and fill", async (id) => {
    const [n, s, c, f] = attrsOf(id);
    const color = processColor(theme.colors[c]);
    await render(<Card id={id} theme={theme} width={120} />);

    expect(screen.getAllByTestId("card-symbol")).toHaveLength(n + 1);
    for (const shape of screen.getAllByTestId("card-shape")) {
      expect(shape.props.d).toBe(theme.shapes[s].d);
      expect(shape.props.stroke.payload).toBe(color);
      expect(shape.props.strokeWidth).toBe(theme.stroke);
      if (f === 0) expect(shape.props.fill).toEqual({ type: 0, payload: color });
      else expect(shape.props.fill).toBeNull();
    }
    const stripes = screen.queryAllByTestId("card-stripes");
    expect(stripes).toHaveLength(f === 1 ? n + 1 : 0);
    for (const s of stripes) expect(s.props.stroke.payload).toBe(color);
  });
});

test("striped symbols each reference their own stripe mask", async () => {
  // Card 55 is three striped symbols (count 2, fill 1).
  await render(<Card id={55} theme={classic} width={120} />);
  const refs = screen.getAllByTestId("card-stripes").map((p) => p.props.mask);
  expect(refs.every((r) => /^stripe/.test(r))).toBe(true);
  expect(new Set(refs).size).toBe(3);
});

test("board lays portrait cards 3x4 and widens the grid to fit", () => {
  // Phone: 12 cards fill a 3x4 grid's width.
  expect(boardLayout(358, 800, 12)).toEqual({ cols: 3, cardW: (358 - 20) / 3 });
  // 21 cards fit within the area on more columns.
  const { cols, cardW } = boardLayout(358, 560, 21);
  expect(cols).toBeGreaterThan(3);
  const rows = Math.ceil(21 / cols);
  expect(cols * cardW + (cols - 1) * 10).toBeLessThanOrEqual(358.0001);
  expect(rows * cardW * CARD_RATIO + (rows - 1) * 10).toBeLessThanOrEqual(560.0001);
  // iPad scales up.
  expect(boardLayout(800, 1400, 12).cardW).toBeGreaterThan(200);
});

test("a card registers on raw touch-down without claiming the single JS touch responder", async () => {
  // React Native gives one view the touch responder at a time: while one finger is still down on
  // a card, a second finger on another card never reaches a Pressable's onPressIn. Raw touch
  // events reach every card, so overlapping two-thumb taps each count.
  const onPressIn = jest.fn();
  await render(<Card id={0} theme={classic} width={120} onPressIn={onPressIn} />);
  const card = screen.getByTestId("card-0");
  expect(card.props.onStartShouldSetResponder).toBeUndefined();
  await fireEvent(card, "touchStart", { nativeEvent: { timestamp: 0 } });
  expect(onPressIn).toHaveBeenCalledTimes(1);
  // VoiceOver activation selects the card without a synthesized touch.
  expect(card.props.accessible).toBe(true);
  await fireEvent(card, "accessibilityTap");
  expect(onPressIn).toHaveBeenCalledTimes(2);
});

test("a card's touch area reaches halfway across the gap to its neighbours", async () => {
  // Both boards leave 10 pt between cards; a finger landing in that gap belongs to the nearest card
  // instead of the board behind it, which handles no touches.
  await render(<Card id={0} theme={classic} width={120} onPressIn={() => {}} />);
  expect(screen.getByTestId("card-0").props.hitSlop).toBe(CARD_GAP / 2);
});
