import { attrsOf } from "@set/core";
import { render, screen } from "@testing-library/react-native";
import { processColor } from "react-native";
import { boardLayout } from "../components/Board";
import { CARD_RATIO, Card } from "../components/Card";
import { bold } from "../themes/bold";
import { classic } from "../themes/classic";

const ALL_IDS = Array.from({ length: 81 }, (_, i) => i);

describe.each([
  ["classic", classic, false],
  ["classic", classic, true],
  ["bold", bold, false],
  ["bold", bold, true],
])("%s theme, colorblind %s", (_name, theme, colorblind) => {
  test.each(ALL_IDS)("card %i renders its count, shape, color, and fill", async (id) => {
    const [n, s, c, f] = attrsOf(id);
    const color = processColor((colorblind ? theme.cb : theme.colors)[c]);
    await render(<Card id={id} theme={theme} colorblind={colorblind} width={120} />);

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
    if (colorblind) expect(screen.getByTestId("card-mark")).toHaveTextContent(theme.cbNames[c]);
    else expect(screen.queryByTestId("card-mark")).toBeNull();
  });
});

test("striped symbols each reference their own stripe mask", async () => {
  // Card 55 is three striped symbols (count 2, fill 1).
  await render(<Card id={55} theme={classic} colorblind={false} width={120} />);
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
