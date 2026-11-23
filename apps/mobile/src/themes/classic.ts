import { CLASSIC_SHAPES, type Theme } from "./shapes";

// Values copied exactly from card-themes.html's THEMES entry "classic" (req 36).
export const classic: Theme = {
  id: "classic",
  name: "Classic table",
  desc: "White rounded cards and bold saturated inks, like the physical card-game genre. Diamond, capsule, and an S-bend wave.",
  page: "#e9ebf0",
  card: "#ffffff",
  cardShadow: "0 1px 2px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.08)",
  selRing: "#f2b705",
  text: "#161a22",
  colors: ["#e0262f", "#14964a", "#6b2aa0"],
  names: ["Red", "Green", "Purple"],
  cb: ["#d55e00", "#0072b2", "#1a1a1a"],
  cbNames: ["O", "B", "K"],
  stroke: 3.6,
  stripe: { dir: "h", gap: 5.5, w: 1.5 },
  w: "21%",
  shapes: CLASSIC_SHAPES,
};
