import { CLASSIC_SHAPES, type Theme } from "./shapes";

// Values copied exactly from card-themes.html's THEMES entry "bold" (req 36).
export const bold: Theme = {
  id: "bold",
  name: "Bold contrast",
  desc: "Same shapes as Classic with heavy outlines and wider stripe spacing, for small phones and fast multiplayer scanning.",
  page: "#e3e6ec",
  card: "#ffffff",
  cardShadow: "inset 0 0 0 2px #161a22",
  selRing: "#ff2d55",
  text: "#161a22",
  colors: ["#ff2d55", "#00a86b", "#2f5bff"],
  names: ["Rose", "Jade", "Blue"],
  cb: ["#e69f00", "#0072b2", "#000000"],
  cbNames: ["O", "B", "K"],
  stroke: 5,
  stripe: { dir: "h", gap: 7, w: 2.6 },
  w: "22%",
  shapes: CLASSIC_SHAPES,
};
