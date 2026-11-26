// Draws the app icon from the in-app logo geometry: the Set mark in the Classic inks on the
// Classic card white, so the icon reads as one card holding a set. Rendered at 1024 px with
// rsvg-convert (brew install librsvg).
// Usage: npx tsx scripts/make-icon.ts apps/mobile/assets/icon.png
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { CLASSIC_SHAPES } from "../apps/mobile/src/themes/shapes";
import { logoSvg } from "../apps/mobile/src/ui/logoMark";

// Read the inks from the theme file rather than copying them, since themes are never edited here.
const theme = readFileSync(
  new URL("../apps/mobile/src/themes/classic.ts", import.meta.url),
  "utf8",
);
const inks = JSON.parse(/colors: (\[[^\]]+\])/.exec(theme)![1]) as [string, string, string];
const card = /card: "(#[0-9a-f]+)"/.exec(theme)![1];

// A square box around the 100 x 80 mark, with the margin iOS's icon mask leaves clear.
const svg = logoSvg(inks, CLASSIC_SHAPES, card, "-11 -20 122 122").replace(
  ">",
  `><rect x="-11" y="-20" width="122" height="122" fill="${card}"/>`,
);
execFileSync("rsvg-convert", ["-w", "1024", "-h", "1024", "-o", process.argv[2]], { input: svg });
