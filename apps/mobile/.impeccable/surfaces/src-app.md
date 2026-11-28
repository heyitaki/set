---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: []
---

Scope: the whole iOS app (game, home, flow, settings, stats, friends, sign-in). Mode: operate.

## Direction contract

THESIS: The cards' three inks are the only color on screen. Refuses the category default of a colorful, gamified game shell with badges, gradients and chrome around the board.

OWN-WORLD: iOS system neutrals (label, secondaryLabel, systemBackground, grouped backgrounds, separators) in light by default with a dark switch, accented only by the theme's three card inks; filled primary button in its mode's ink; SF Pro at system text styles; SF Symbols; grouped inset lists for settings-shaped content. Card art comes from the theme files untouched.

STORY: A player opens the app, starts or joins a game in one or two taps, and spends all their attention on the board. Finding a set feels instant and rewarding; a miss is clear without drama.

FIRST VIEWPORT: In a game, the status bar is hidden; the Back control and the clock sit in the ears beside the Dynamic Island; the board fills everything below down to the home indicator. On home, the Spotter logo and a large "Set" title, Play with friends as the one primary button, then Daily, Solo and Drills as list rows.

FORM: native iOS minimalism; seed: none (pinned) "looks really minimalist and clean for ios. we want things to feel snappy and elegant. getting a set should feel really satifying - sound + quick but nice animation + haptics". Signature interaction: the set take, a spring pop and glow on the three cards, then shrink and fade (about 250 ms) over replacements already in place, with a heavy haptic impact plus the success notification and a bright chime; game state updates instantly underneath.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
