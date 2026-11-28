import { THEMES } from "../themes";
import { accentsFor, contrast } from "../ui/accents";
import { DARK, LIGHT } from "../ui/colors";

// White labels on ink fills (Yes, No, primary buttons) and ink text on the page, in list cells
// and on tinted buttons must meet WCAG AA body contrast in every theme and scheme.
test.each(THEMES.flatMap((t) => [false, true].map((dark) => [t.id, dark] as const)))(
  "%s accents reach 4.5:1 (dark %s)",
  (id, dark) => {
    const a = accentsFor(id, dark);
    const scheme = dark ? DARK : LIGHT;
    for (const fill of a.fill) expect(contrast(fill, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    a.text.forEach((text, i) => {
      expect(contrast(text, scheme.groupedBackground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(text, scheme.groupedCell)).toBeGreaterThanOrEqual(4.5);
      // A secondary button's label on its own tint.
      expect(contrast(text, a.tint[i]!)).toBeGreaterThanOrEqual(4.5);
    });
  },
);

test("an ink that already passes is left as the theme defines it", () => {
  expect(accentsFor("classic", false).fill[2]).toBe("#6b2aa0");
});

test("small gray in-game text reaches 4.5:1 on the game surface", () => {
  for (const s of [LIGHT, DARK])
    expect(contrast(s.hudSecondaryLabel, s.groupedBackground)).toBeGreaterThanOrEqual(4.5);
});
