// Draws the app icon from the in-app logo geometry: Spotter in the Classic green and card white
// on a pale tint of the same green. Rendered at 1024 px with rsvg-convert (brew install librsvg).
// Usage: npx tsx scripts/make-icon.ts apps/mobile/assets/icon.png
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ICON_BOX, logoSvg } from "../apps/mobile/src/ui/logoMark";

// Read the colours from the theme file rather than copying them, so the icon follows the theme.
const theme = readFileSync(
  new URL("../apps/mobile/src/themes/classic.ts", import.meta.url),
  "utf8",
);
const green = (JSON.parse(/colors: (\[[^\]]+\])/.exec(theme)![1]) as string[])[1];
const card = /card: "(#[0-9a-f]+)"/.exec(theme)![1];
const text = /text: "(#[0-9a-f]+)"/.exec(theme)![1];

// The field: 15% of the green over the card white.
const mix = (a: string, b: string, t: number) =>
  "#" +
  [1, 3, 5]
    .map((i) => {
      const v = Math.round(
        parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t),
      );
      return v.toString(16).padStart(2, "0");
    })
    .join("");

const svg = logoSvg({ body: green, eye: card, face: text }, ICON_BOX, mix(green, card, 0.15));
execFileSync("rsvg-convert", ["-w", "1024", "-h", "1024", "-o", process.argv[2]], { input: svg });
