import { attrsOf } from "@trios/core";
import { render, screen } from "@testing-library/react-native";
import { processColor } from "react-native";
import { boardCardWidth } from "../components/Board";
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
      else if (f === 1) expect(shape.props.fill.brushRef).toMatch(/^stripe/);
      else expect(shape.props.fill).toBeNull();
    }
    if (colorblind) expect(screen.getByTestId("card-mark")).toHaveTextContent(theme.cbNames[c]);
    else expect(screen.queryByTestId("card-mark")).toBeNull();
  });
});

test("striped symbols each reference their own stripe pattern", async () => {
  // Card 55 is three striped symbols (count 2, fill 1).
  await render(<Card id={55} theme={classic} colorblind={false} width={120} />);
  const refs = screen.getAllByTestId("card-shape").map((p) => p.props.fill.brushRef);
  expect(new Set(refs).size).toBe(3);
});

test("board cards fill 3 columns and shrink to fit 7 rows", () => {
  // Phone: width-bound at 12 cards, height-bound at 21.
  expect(boardCardWidth(358, 640, 12)).toBeCloseTo((358 - 16) / 3);
  const w21 = boardCardWidth(358, 560, 21);
  expect(7 * (w21 / CARD_RATIO) + 6 * 8).toBeLessThanOrEqual(560.0001);
  // iPad scales up.
  expect(boardCardWidth(800, 1000, 12)).toBeGreaterThan(200);
});
