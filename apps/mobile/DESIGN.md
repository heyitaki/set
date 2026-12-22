---
name: Set
description: A native iOS shell that wears the card inks as its accents, with faint cards falling behind the open screens.
colors:
  label-ink: "#000000"
  on-ink: "#FFFFFF"
  background: "#FFFFFF"
  grouped-background: "#F2F2F7"
  grouped-cell: "#FFFFFF"
  secondary-label: "rgba(60, 60, 67, 0.6)"
  hud-secondary-label: "#6A6A70"
  tertiary-label: "rgba(60, 60, 67, 0.3)"
  separator: "#C6C6C8"
  fill: "rgba(120, 120, 128, 0.16)"
  tertiary-fill: "rgba(118, 118, 128, 0.12)"
  destructive: "#FF383C"
  label-ink-dark: "#FFFFFF"
  on-ink-dark: "#000000"
  background-dark: "#000000"
  grouped-background-dark: "#000000"
  grouped-cell-dark: "#1C1C1E"
  secondary-label-dark: "rgba(235, 235, 245, 0.6)"
  hud-secondary-label-dark: "#8D8D93"
  tertiary-label-dark: "rgba(235, 235, 245, 0.3)"
  separator-dark: "#38383A"
  fill-dark: "rgba(120, 120, 128, 0.32)"
  tertiary-fill-dark: "rgba(118, 118, 128, 0.24)"
  destructive-dark: "#FF4245"
  ink-red: "#e0262f"
  ink-green: "#14964a"
  ink-purple: "#6b2aa0"
  ink-green-fill: "#128441"
  ink-red-light-text: "#d7242d"
  ink-green-light-text: "#117e3e"
  ink-red-dark-text: "#eb7278"
  ink-green-dark-text: "#66bb89"
  ink-purple-dark-text: "#9f75c1"
typography:
  large-title:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: "41px"
  title1:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "34px"
  title2:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: "28px"
  title3:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "25px"
  headline:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: "22px"
  body:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: "22px"
  callout:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "21px"
  subheadline:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "20px"
  footnote:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  caption1:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  caption2:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: "13px"
  numeric:
    fontFamily: "SF Pro, -apple-system, system-ui"
    fontFeature: "tnum"
rounded:
  card: "14px"
  cell: "26px"
  control: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "32px"
  min-target: "44px"
  hit-slop: "8px"
components:
  button-primary:
    backgroundColor: "{colors.ink-purple}"
    textColor: "#FFFFFF"
    typography: "{typography.headline}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
    height: "52px"
  button-primary-dark:
    backgroundColor: "{colors.ink-purple}"
    textColor: "#FFFFFF"
  button-secondary:
    backgroundColor: "14% of the button's ink over grouped-background (24% in dark)"
    textColor: "{colors.ink-purple}"
    typography: "{typography.headline}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
    height: "52px"
  button-plain:
    textColor: "{colors.ink-purple}"
    typography: "{typography.headline}"
    padding: "12px 20px"
  button-destructive:
    textColor: "{colors.destructive}"
    typography: "{typography.headline}"
    padding: "12px 20px"
  button-small:
    rounded: "{rounded.control}"
    padding: "4px 14px"
    height: "32px"
  list-section:
    backgroundColor: "{colors.grouped-cell}"
    rounded: "{rounded.cell}"
  list-row:
    textColor: "{colors.label-ink}"
    typography: "{typography.body}"
    padding: "12px 16px"
    height: "52px"
  list-row-pressed:
    backgroundColor: "{colors.tertiary-fill}"
  input:
    backgroundColor: "{colors.grouped-cell}"
    textColor: "{colors.label-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.cell}"
    padding: "12px 16px"
    height: "52px"
  input-search:
    backgroundColor: "{colors.fill}"
  hud-back:
    textColor: "{colors.label-ink}"
    typography: "{typography.body}"
  score-column:
    textColor: "{colors.label-ink}"
    typography: "{typography.title2}"
  game-toast:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.label-ink}"
    typography: "{typography.footnote}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
  lockout-ring:
    textColor: "{colors.label-ink}"
    typography: "{typography.title2}"
    size: "72px"
---

# Design System: Set

## Overview

**Creative North Star: "The Table, Dealt In"**

The app is a native iOS table dealt in the cards' own three inks. Structure stays native (iOS system neutrals for surfaces and text, SF Pro at the system text styles, SF Symbols, grouped inset lists), and the inks of the chosen card theme carry every accent: actions, icon tiles, selection, progress, headings of emphasis and empty states. Off the board, a few faint cards fall behind the open screens. The colorful, gamified category default (badges, gradients, decorated frames around the board) stays rejected: color comes only from the three inks, never from a separate brand palette.

Density is native and relaxed outside the game and total inside it: in a game the status bar is hidden, the Back control and clock sit in the ears beside the Dynamic Island, and the board takes everything else down to the home indicator. The one place the system gets loud is the set take, which spends its energy on motion, sound and haptics rather than on color or chrome.

The app is light by default whatever the phone's own appearance; dark is a "Dark mode" switch under Theme in Settings (`appearance` in `src/settings.ts`, applied with `Appearance.setColorScheme` so native headers, switches and alerts follow it). Both modes stay first class: every chrome color has a light and a dark value, and the inks are lifted toward white for text and strokes in dark mode.

**Key Characteristics:**

- Neutral iOS surfaces and text; the three card inks are the only accent hues.
- Each ink owns a family: purple for friends and the daily, green for solo play and progress, red for drills and practice. A screen's filled button wears its family's ink.
- The logo is Spotter: a green capsule from the deck peeking up and glancing sideways, as if it just spotted a set.
- SF Pro at the iOS text style sizes, with tabular numerals wherever a number changes in place.
- Grouped inset lists for anything settings shaped, with 26pt continuous corners.
- A full-bleed game surface with the HUD in the Dynamic Island's ears.
- Snappy motion on the UI thread that never delays game state.

## Colors

A system-neutral palette in two schemes, accented by the chosen card theme's three inks (`src/ui/accents.ts`, `useAccents()`).

### Inks (accent)

Each ink owns a part of the app, and a screen that belongs to one family wears that ink on its biggest surfaces (hero tile, filled button, score, headers). A screen shows purple only where friends or account actions sit on it.

- **Purple ink** (`ink-purple`, `ACTION_INK`; blue `#2f5bff` in Bold): friends, the daily, account and generic actions. "Play with friends", the daily screen and its leaderboard, sign-in, Challenge and Share buttons, the nav back chevron, the selected theme frame, the multiplayer stats tab.
- **Green ink** (`ink-green`, `SOLO_INK`): solo play, progress and success. The Solo header and tiles, the Play and Play again buttons of solo modes, solo scores, the whole stats screen (its Stats button on home, sign-in prompt, Trends and Activity tabs, heatmap), filled found-set slots, drill "Yes".
- **Red ink** (`ink-red`, `DRILL_INK`): drills, practice and misses. The Drills and practice headers and tiles, the Play buttons and scores of drills, the Weakness tab with its "Sets you found" rate, its weak kinds (bar, percentage and the word "Weak") and its "Show numbers" button, the streak flame, the lockout ring and countdown, drill "No".
- **All three, in turn:** lobby seats by join order and teams by number. The room code and the in-game scoreboard stay in label ink, so a game's color belongs to the cards.
- `useAccents()` (`accentsFor` in `src/ui/accents.ts`) derives three versions of each ink. `.fill` is for surfaces under white text: the theme's ink, darkened in 4% steps toward black until white reaches 4.5:1 (Classic green becomes `#128441`; red and purple already pass). `.text` is for text, icons and strokes: darkened until it reaches 4.5:1 on both the page and a list cell in light mode, and lifted at least 35% toward white in dark mode. `.tint[ink]` is that ink washed solid into the grouped background (14% light, 24% dark) for tinted buttons and round icon buttons; it is opaque so backdrop cards never show through. `src/__tests__/accents.test.ts` holds every theme and scheme to these ratios.
- Mode families map to inks in `MODE_INK` (`src/modes.ts`): solo green, drills red, daily purple.

### Primary

- **Label Ink** (`label-ink` light, `label-ink-dark` dark): primary text, unaccented icons, the game clock.

### Neutral

- **Background** (`background`, `background-dark`): plain screens (`Screen plain`).
- **Grouped Background** (`grouped-background`, `grouped-background-dark`): the default screen color, the navigation header, and the game surface behind the board.
- **Grouped Cell** (`grouped-cell`, `grouped-cell-dark`): list sections and text inputs sitting on the grouped background.
- **Secondary Label** (`secondary-label`, `secondary-label-dark`): subtitles, row values, section headers and footers, list row icons, placeholders.
- **HUD Secondary Label** (`hud-secondary-label`, `hud-secondary-label-dark`): small gray text in a game (the HUD counter, scoreboard names) and the version line in the Settings footer. A gray that reaches 4.5:1 on the grouped background, which Secondary Label misses in light mode.
- **Tertiary Label** (`tertiary-label`, `tertiary-label-dark`): row chevrons, the room code placeholder, unselected circles in the friend picker.
- **Separator** (`separator`, `separator-dark`): hairline row dividers, the lockout ring track, found-set slot outlines.
- **Fill** (`fill`, `fill-dark`): search fields, segmented-control tracks, toasts, the player-name label on another player's take.
- **Tertiary Fill** (`tertiary-fill`, `tertiary-fill-dark`): the pressed state of a tappable list row.

### Semantic

- **Destructive** (`destructive`, `destructive-dark`): destructive buttons, destructive list rows, and the delete-account and reset-stats tiles. It is the one hue outside the three inks.

### Card art (content, not system)

The card theme files in `src/themes/` (Classic table, Bold contrast) supply the card face color, symbol inks, stripes, the card shadow, and the selection ring color (`selRing`). Chrome borrows the theme's three `colors` as its accents and nothing else from the theme (the card face, shadow, `page` and `selRing` stay on cards, the theme previews and the own-take glow). Choosing Bold in Settings recolors the chrome with Bold's inks.

### Named Rules

**The Three Inks Rule.** Every accent hue in the chrome is one of the chosen theme's three card inks, through `useAccents()`. No other brand tint, no gradients, no fourth accent; `destructive` stays for destructive actions, and the iOS Switch keeps its system on state.

**The Ink Means Something Rule.** An ink marks a role (action, a mode family, success, a miss), not decoration; the same thing wears the same ink on every screen. Color is never the only cue: labels, icons and shape carry the meaning too.

## Typography

**Display Font:** SF Pro (the iOS system font; no `fontFamily` is set anywhere)
**Body Font:** SF Pro
**Label/Mono Font:** none; numbers use SF Pro with tabular figures (`numeric`, `fontVariant: tabular-nums`)

**Character:** The iOS text style ramp as shipped, weight doing the hierarchy work. Nothing is uppercase, tracked, or decorative.

### Hierarchy

- **Large Title** (700, 34/41): the "Set" title on home, sign-in, results and the room screen; Settings, Stats and Friends get the same size from the native `headerLargeTitle`.
- **Title 1** (700, 28/34): headings on the flow screens (play, start, daily, challenge, room).
- **Title 2** (700, 22/28): profile headings, the lockout countdown digit and scoreboard numerals.
- **Headline** (600, 17/22): regular button labels, the game clock and a room's cards-left count.
- **Body** (400, 17/22): list row titles and values, input text, the HUD's "Back".
- **Subheadline** (400, 15/20): row subtitles, the streak line, theme names; small button labels use it at weight 600.
- **Footnote** (400, 13/18): section headers and footers, toasts, and at 600 the HUD counter and the take player-name label.
- **Caption 1** (400, 12/16): stats chart labels, and scoreboard names at 600.

### Named Rules

**The System Style Rule.** Text uses a `typography` entry from `src/ui/type.ts`, optionally with another weight; never a free font size. Dynamic Type scales these; HUD text caps at `maxFontSizeMultiplier` 1.3, and the clock, the counter and the stats tabs shrink to fit.

**The Steady Digits Rule.** Any number that changes while visible (clock, counters, scores, countdown) spreads `numeric` so it does not jitter.

## Layout

All values are iOS points; the spacing scale is `xs` 4, `sm` 8, `md` 12, `lg` 16, `xl` 20, `xxl` 32.

- **Screens.** `Screen` scrolls on the grouped background with a 16pt gap between blocks; home and settings widen the gap to 20 and add 16 on top. Sections and standalone buttons sit 16pt in from the screen edges. A sticky footer (`Screen footer`) pads 16 and respects the bottom safe area.
- **iPad.** Content is capped at a readable width of 640pt and centered; the game board is not capped.
- **Touch targets.** Minimum 44pt (`min-target`), with an 8pt `hitSlop` on buttons. Buttons and list rows are at least 52pt tall.
- **Home.** The logo and the large title, round 36pt tinted icon buttons in 44pt targets with Settings always rightmost: signed in, Stats (green) and Profile (purple) sit before it; signed out, a small purple tinted "Sign in" capsule replaces them, since signing in is what unlocks stats and multiplayer, an optional streak line with a red flame, the single filled "Play with friends" button, then Daily (its "New" in purple), Solo and Drills as grouped list sections with ink tiles under green and red headers.
- **Hero tile.** Start, Daily and Play with friends open with a 72pt ink tile of the mode's symbol above the title; the stats empty states use a 64pt tile.
- **Charts.** `LineChart` plots against real dates: three to five round y ticks that carry their unit ("3:00", "12 sets", "80%"), local dates on the x axis (last, plus first and middle when they fit, each date once), a dot per point up to 24 points, and a legend when there are two lines. Each stats chart has a plain title with "Lower/Higher is better" and a "Best ever", "Best in 3 months" or "Best in 30 days" caption followed by "Last played". The activity heatmap scrolls sideways (13pt cells, ending at today) with month and weekday labels and a None to 4+ games scale.
- **Weakness chart.** One row per kind of set, weak kinds first and then by find rate, lowest first. A row leads with an example set of that kind: three 24pt cards in the player's theme on a Grouped Background patch (4pt padding, 2pt gaps, 6pt corners), where each feature that differs takes its three values and every other feature stays the same. Beside it are the kind's name in Body and a bar of its find rate on a 10pt Fill track with 3pt corners, then the percentage in Subheadline at Headline weight, right-aligned in a column 46pt wide times the text scale so every track ends at the same x. A 2pt by 18pt tick in Label crosses each track at the player's overall rate, and a Footnote legend above the rows names it ("Your overall rate, 48%") beside a short copy of that mark, 2pt wide and 12pt tall times the text scale, level with the legend's first line. A weak kind's bar and percentage are in the red text ink, with "Weak" in Subheadline at the name's right. Practice links go to at most two weak kinds, those with the lowest find rates: under each, its two links follow as rows whose titles start where the names do, their tiles under the example cards. Any further weak kind says "Weak" and has no links. Every other bar is Secondary Label with its percentage in Label: that grey keeps at least 3:1 against the track in both schemes, which a pale red did not. While the figures are hidden, a kind with fewer than 30 chances says "Only 12 chances" in Footnote and Secondary Label under its bar, since it is never marked weak. The figures ("Found 27% of 188 chances, 8.6 s to spot", "Drills: 100% right, 1.8 s per answer") show under every bar after "Show numbers", a small plain button at the section header's right, and close again when the tab is left; VoiceOver reads them either way. A kind seen only in drills has no bar and always shows its drills line, and with no found rate at all there is no legend, tick or button. Hairlines start at the text of the row above them: at the names beside the cards, and at a link's title once rows stack. Above a text scale of 1.6 the name, bar and figures go under the example cards and take the cell's width, the legend and the links start at the cell's 16pt inset, and "Weak" drops under a name it does not fit beside.
- **Stats windows.** Below the tabs, "30 days", "3 months" and "All time" sit in one row of equal-width `radius.control` capsules at least `minTarget` tall, whose labels wrap at larger text sizes: only the chosen option has the tab's ink tint as background and its ink text at Headline weight; the others use Secondary Label, and Activity has no picker. A tab opens on the last picked window (30 days at first) or the next wider one that has data for it, and keeps it for the visit. A player with no stats at all sees only the empty state, with no tabs. A tab with no games yet has no picker, and a picked window with nothing in it says so ("No finished games in the last 30 days"). On Weakness, while the window reaches back past the day per-day counting began, a Footnote line in Secondary Label under the picker reads "Some games from Aug 12 or earlier are only in All time."; when no kind has enough chances in the window to be marked weak, the footer under the chart ends with "A kind needs 30 chances before it can be marked weak." Each option's accessibility label starts with its visible words ("30 days, time range").
- **Dates and times.** Only through `src/dates.ts`: the device's time zone and locale, "Aug 12", with the year only outside the current one ("Aug 12, 2025"), times as the locale writes them. Never ISO strings or UTC, even for the UTC daily (its screen shows today's local date and when the next puzzle starts, "today at 4:00 PM").
- **Backdrop.** `Screen backdrop` draws `CardDrift` behind home, start, daily, play, results and the room lobby: faint cards in the inks (14% opacity light, 16% dark, low enough that text over them stays readable) with their symbol punched out, falling on a loop from above the window's top edge to below its bottom edge. It always spans the whole window: routes with a header and a backdrop are in `CLEAR_HEADER` (`app/_layout.tsx`), which clears the bar so cards pass behind it while content still starts below it. One of the nine cards enters every 3.3 seconds, so six or seven show at any moment. Every fall takes a fresh column anywhere across the width, apart from the card before it and changing only while the card is out of view. Each fall takes 16 to 29 seconds while the card turns 22 to 56 degrees; five of the nine make one 3D flip on the way down that briefly shows a plain ink back. Every backdrop reads one clock, so a pushed screen carries on the same cards; the clock stops under Reduce Motion, while no backdrop screen is on top (as in games) and in the background, and picks up where it stopped. Dense list and form screens (settings, stats, friends, sign-in) and game screens have none.
- **Board.** 12pt side margins, 10pt gap between cards, cards are portrait at 1:1.55 (width to height). The layout tries 3 to 7 columns, reserves at least four rows, and picks the column count that gives the largest card; a phone with 12 cards lands on 3 by 4. The board centers in the space left by the HUD and any strip below it.

### Game HUD layout

- Game screens set `statusBarHidden` and hide the navigation header; the HUD replaces both.
- **Ears (Dynamic Island phones, top inset 59pt or more and width at least 390pt):** the HUD lives in the top inset, so the board starts right under it. The island is 125.3pt wide on every island iPhone (126 in the code) and its center sits 29.7pt above the top safe inset (measured: 59pt inset on iPhone 16, 62pt on 17 Pro and Pro Max, 68pt on Air). Each ear is `(screen width - 126) / 2` wide; the Back control is centered in the left ear and the readouts in the right one, both centered vertically on the island, which keeps them clear of the screen's corner curves.
- **Bar (notch and home-button phones, plus island phones narrower than 390pt, including iPhone Air under Display Zoom at about 375pt with an inset still past 59pt):** a 44pt row right under the top safe inset (at least 8pt from the top on a home-button phone, whose inset is zero with the status bar hidden), its sides lined up with the board's edges. Notch ears are too short for the two-line readout, and on the older, wider notches its top corner would reach the screen's curve.
- **Back control:** an iOS back button, the `chevron.left` symbol (17pt, semibold) beside "Back" in Body, both in label ink, no background, a 44pt-tall target at least 44pt wide, 40% opacity while pressed, Dynamic Type capped at 1.3; accessibility label "Back, leave game", which starts with the visible word so Voice Control finds it. It returns to the previous screen, or home when there is none. About 60pt wide, it fits the narrowest island ear (133pt on a 393pt screen) with room on both sides. In a solo game the bar's row ends on the board's top edge, with Back over the first column, so Back's touch area sits 5pt above the row: the 5pt just above the top-left card belong to that card, and a finger there selects it instead of leaving the game.
- **Readouts:** the clock (whole seconds, `m:ss` or `h:mm:ss` from `formatClock`; a trial's countdown rounds up so it opens on 1:00 and ends on 0:00; Headline at 20pt leading, label, tabular) over the counter (Footnote 600 at 16pt leading, HUD secondary label, tabular, shrinks to fit), centered in an ear or right-aligned in the bar. Both cap Dynamic Type at 1.3 and stay on one line; the island clock caps its width at 88pt to clear the screen corner. Trials show the sets taken, find-all the sets found and drills the round (the daily is a find-all board). Full deck shows the cards left in the deck as the `rectangle.portrait.on.rectangle.portrait` glyph beside the number, no word (accessibility label "N cards left"). Solo modes pass their clock and drills count from mount. Room games show no clock, since a rejoin would restart a local one, so their cards-left count takes the clock's place and style.
- **Below the HUD:** a room puts the Scoreboard row next, then a centered toast slot, then the board. A solo `notice` toast floats 8pt under the HUD with 12pt side insets and passes touches through. Find-all adds the FoundSets strip under the board.

### Named Rules

**The Ears Rule.** In a game nothing sits between the HUD and the board. Add a HUD element only to an ear (the bar off island phones) or to the strip under the HUD, never as a new bar.

## Elevation & Depth

The chrome is flat. Depth comes from tonal layering (grouped cells on the grouped background, fill capsules on either) and the native navigation header (opaque, or clear on backdrop screens), which explicitly keeps shadows and Liquid Glass transparency off so content stays below it.

### Shadow Vocabulary

- **Card shadow** (from the theme's `cardShadow`): content, drawn on every card.
- **Selection ring** (`0 0 0 3px` in the theme's `selRing`, layered over the card shadow): a selected card.
- **Own-take glow** (`0 0 8px 0px` in the theme's `selRing` at 50% alpha): only on the ghost copies of a set you just took.

### Named Rules

**The Flat Chrome Rule.** Chrome never casts a shadow. Glow belongs to the set take and nowhere else.

## Shapes

- **Capsule** (`control`, 9999): every button, round icon button, toast, and the take name label.
- **Continuous large corner** (`cell`, 26): grouped list sections and text inputs; sections clip their rows.
- **Theme preview frame** (`card`, 14): the theme picker tiles in Settings, with a 2pt border in label ink when chosen.
- **Playing cards:** corner radius is 7.2% of the card's height, set in `Card.tsx`, so it scales with the board.
- **Found-set slots:** 6pt corners with a hairline separator outline.
- **Separators** are hairlines, inset to the row text: 16pt, plus the icon and its 12pt gap when the row has one (32pt for a plain symbol and 42pt for a tile at the default text size, growing with the icon up to a text scale of 1.6).

## Components

### Buttons

Quiet and native, with one ink capsule as the voice of the screen.

- **Shape:** capsule (9999), minimum height 52, padding 12 by 20, 8pt gap between icon and label.
- **Primary:** ink fill (the `ink` prop, purple by default; the mode's ink for Play and Play again), white text, Headline label, optional leading SF Symbol in the text color.
- **Secondary:** that ink's `tint` background and ink text (the iOS tinted button). **Plain:** no background, ink text (as "Forgot password?" on sign-in). **Destructive:** no background, destructive text.
- **Small:** minimum height 32, padding 4 by 14, Subheadline at weight 600.
- **States:** pressed drops opacity to 0.6; disabled to 0.35. Buttons stretch to the container width unless `inline`.

### Lists

- **ListSection:** optional Footnote header and footer in secondary label (with `headerColor`, the header is Subheadline 600 in that ink, for a section that belongs to one family), inset 16 from the section edge; rows on a grouped cell with 26pt corners and hairline separators between rows. With `headerAccessory`, a small plain Button sits at the header's right end, its title ending where the cells' text does (the header row gives up the button's 14pt side padding), and moves under the header when the two do not fit. A header left alone on its line can run to the row's end, 2pt from the section edge, before it wraps.
- **ListRow:** 52pt minimum, padding 12 by 16, 12pt gaps. Optional 20pt SF Symbol in secondary label, or with `tint` a white symbol on a 30pt ink tile (`IconTile`, 27% continuous corners) as in iOS Settings, Body title (destructive rows use the destructive color), Subheadline subtitle, right-aligned Body value in secondary label (or `valueColor`), an accessory slot (native Switch), and a 14pt chevron in tertiary label. Pressed rows fill with tertiary fill.
- Use a list for anything settings shaped or for choosing a mode; use a Button only for the screen's main action, or small and plain as a row's accessory or in a section's header (`headerAccessory`).

### Inputs / Fields

- **Style:** grouped cell background, 26pt corners, 16pt horizontal padding, Body text at 52pt minimum height, secondary label placeholder, label-colored caret.
- **Search:** fill background with a leading `magnifyingglass` symbol. An optional secondary-label prefix (such as `@`) sits before the text.

### Icons

SF Symbols through `Icon`, monochrome, weight medium, 20pt by default, tinted label unless the caller passes a color. `IconTile` puts a white semibold symbol on a rounded ink square. Icons are decorative to accessibility; the control carries the label.

### Logo

`Logo` (`src/ui/Logo.tsx`, geometry in `src/ui/logoMark.ts`): Spotter, a capsule in the theme's green ink with eyes in the card white and a face in the theme text ink, leaning 6 degrees and cropped flat at the bottom so it peeks over whatever it sits on; its box is centered on the lean, so neither side is cropped. It has no backdrop, so it reads on the light and dark grouped backgrounds alike. It sits beside the home title, above the sign-in title (64pt), beside the name on the pause cover (56pt) and in the Settings footer over the version line: one Footnote line in HUD secondary label with no background, `Version 1.1.0 (7) · Update 3f9a2c1` (version, build, the end of the running over-the-air update's id), or `· Built in` while the app runs the bundle inside the build. `scripts/make-icon.ts` renders the app icon from the same geometry in the Classic colors on a 15% tint of the green (`iconField`).

### Pause cover

`PauseCover` (`src/components/PauseCover.tsx`): whenever the app is not active (backgrounded, the app switcher, Control Center, a call), a solo game hides under a full-screen `iconField` of the chosen theme (Classic `#dcefe4`, Bold `#d9f2e9`), the same in light and dark, with the home header's lockup centered on it at 56pt: the `Logo` beside "Set", the name in the theme's text ink, which stays dark in dark mode since the field does. No tile, no shadow, no other text, no button, and no animation in or out, so the board never shows in the switcher. Every solo clock stops with it (`src/clock.ts`) and resumes from the same value when it lifts. Rooms never show it.

### Navigation

Native stack. Opaque header on the grouped background (clear on backdrop screens), no shadow, minimal back button (chevron only), action-ink tint. Home draws its own header row; Settings, Stats and Friends use large titles.

### Scoreboard

Information, never controls: no backgrounds, capsules or player colors, so the eye stays on the board. Each player's score is a Title 2 numeral in label ink under a Caption 1 600 name in HUD secondary label; leaders' scores (ties share it; nobody leads at 0) are bold (700) and the rest regular (400), all capped at Dynamic Type 1.3. A rising numeral pops 25% larger and settles over 700ms; under Reduce Motion it dips to 35% opacity and returns over 120ms instead. The row is centered, scrolls horizontally, and sorts by score; a re-sort jumps without animation, since sliding entries would pass through each other.

### Game Toast

A centered fill capsule with Footnote text and an optional small spinner ("Reconnecting…"). Fades in and out over 120ms and passes touches through. Messages: "Too slow" (1.5s), "Already found" (1.2s).

### Lockout Overlay

After a miss, the board dims to 35% and a 72pt ring sits over its center: a 3pt separator track and a 3pt red-ink arc that drains linearly to the deadline, around a red Title 2 countdown digit. The lockout lasts 3s. The overlay takes taps on the board until the deadline even while it fades out, and the game refuses one that reaches a card from just outside the board's edge.

### Found Sets

Find-all only: one hairline slot per set to find, sized from the screen width with cards at most 32pt wide; a found set's three mini cards scale in and its slot outline turns green.

### Cards (content)

`Card` draws a theme's shapes, counts, fills and stripes (stripes run across the symbol's short axis and run up to its outline); registers on touch-down through a raw `onTouchStart`, not a Pressable: React Native's JS responder serves one touch at a time, so a Pressable misses a second thumb that lands while the first is still down. Its touch area reaches 5pt into the gap around it (half the 10pt board gap), so a finger between two cards still lands on one. That reach also holds above the top row and below the bottom row, because the board's neighbors pass touches through: the HUD takes them only on Back, and the found-sets strip and a room's toast slot take none, so a finger that lands just off the board's edge still reaches the card. A second touch start within 80ms of an accepted press on the same card is the same finger's contact dropping and landing again, and is ignored; drills likewise ignore an answer within 80ms of the previous one. Its look belongs to the theme files.

### Motion

Motion runs on the UI thread through Reanimated; all values below are in the code.

- **Select:** the card does not move. A tap that leaves the claim open shows 40ms after the last such tap (`GATHER_MS` in `src/gather.ts`), whether it adds a ring or removes one, so fingers that land less than 40ms apart change their rings in the same frame; the tap that completes the claim draws at once, with any tap still waiting. With a screen reader on, every tap draws at once. Haptics and sounds never wait.
- **Deal in:** every card of a board's first deal flips in at once (`FlipInEasyY`, rotateY 90 to 0 degrees over 200ms, ease-out cubic, on its own view inside one that is never flattened; see `CardMotion.tsx`) and then stays still: no stagger, no spring. Cards that replace a take or fill out the board appear in place with no flip: one that lands where a take's ghost still is stays hidden until that ghost has faded (200, 225 and 250ms for the three slots), then fades in over 120ms. A take whose ghost lands on an older take's still-fading ghost replaces it. On a fixed board, selecting a found card or including it in a miss ends that card's old animation immediately. The rest of the take keeps animating.
- **Reflow:** none. When a take changes the board's layout, the cards jump to their new places, as scoreboard entries re-sort, since sliding cards pass through each other; cards that land under a ghost wait for it as above.
- **Drill rounds:** each round flips in like a first deal. After a wrong answer the missed round stays in place at 50% with a short shake (7, 7, 4pt over 150ms, fading out over its last 60ms), and the next round starts its flip only once it has gone; an answer while it shows drops it at once.
- **Set take (yours):** ghost copies of the three cards sit over the board, staggered 25ms; each springs from 1 to 1.04 (perceptual 40ms, settling in about 60ms, damping ratio 0.7) with the own-take glow, then shrinks to 0.6 over 140ms (ease-in quad) while fading out from 60ms over 140ms. Ghosts are removed after 260ms.
- **Set take (another player's):** ghosts make the same swell without glow and fade; the player's name rises 12pt in a fill capsule and fades over 600ms.
- **Miss:** the three cards shake horizontally (7, 7, 5, 5, 2pt, about 260ms), then the board dims to 35% over 120ms and returns at the lockout deadline.
- **Reduce Motion:** every movement (flip, scale, shake) is removed; each event is still shown as a 120ms opacity change. Cards fade in (after a drill miss, once the missed round's 120ms fade has ended), a miss flashes the cards to 35%, takes and toasts fade, the name label fades in 120ms. These opacity fallbacks opt out of Reanimated's own reduce-motion handling so they always run.

**The One Card Rule.** Two cards never draw in one place at once: whatever leaves a spot (a ghost, a missed round) is gone before the next card shows there.

**The Fairness Rule.** Game state never waits on animation. Taps register on touch-down; the interactive board already holds the replacement cards when the take plays (tappable even while they wait hidden under a ghost), because the taken cards are drawn as non-interactive ghost copies above it (hidden from VoiceOver); the lockout ends at a fixed `performance.now()` deadline whatever the overlay's fade is doing.

### Feedback

`src/feedback.ts`; sounds and haptics each sit behind their own setting, both on by default. Sounds preload when a game HUD mounts with sounds on, or when sounds are turned on while it is mounted. Each voice rewinds when its chime ends so the next play starts inside the call. The audio session is ambient and mixes: game sounds never stop or duck the player's music, and the silent switch mutes them. Chimes wait for the first successful ambient mode setup, and none start while the app is not active.

- **Tap:** light impact on a selection tap (solo: the first two taps; rooms: every accepted tap), and for an already-found set in find-all.
- **Set:** `set.wav` with a heavy impact and the system's success pattern, all at once. Also a correct drill answer. Solo fires it on the completing tap; rooms on the server's `claim_result`.
- **Haptic timing:** expo-haptics starts each haptic from a task queued on the JS thread, so a synchronous render in the same touch would run (and mount) first. A tap or drill answer that fires feedback renders in `startTransition`, which queues the render behind the haptic (a tap that leaves the claim open renders later still, see Select), and a finished solo game saves in a later task and opens Results when its screen is focused. Room messages already render in a later task. A finished room game is stored at once, and the screens that list games are notified 100 ms later so their synchronous render does not hold the last set's haptic. The server sends the last set's `claim_result` and `set_taken` before it writes the game and its ratings to the database, then sends `game_over` with ratings and the lobby state. A board card re-renders only when its own props change, so the next tap's haptic does not wait for the whole board.
- **Miss:** error notification haptic plus `miss.wav`. Also a wrong drill answer.
- **Too slow:** a toast only; never the miss feedback.

## Do's and Don'ts

### Do:

- **Do** take every chrome color from `useColors()` and every accent from `useAccents()` so both schemes and both themes work; pair each new neutral role with a light and a dark value in `src/ui/colors.ts`.
- **Do** use one filled ink Button for a screen's main action and grouped list rows for the choices around it, as home does.
- **Do** use a `typography` style for every text and spread `numeric` on any number that changes in place.
- **Do** keep controls capsule shaped (`radius.control`) and grouped surfaces at `radius.cell` (26).
- **Do** keep 44pt minimum targets and 52pt rows and buttons.
- **Do** give every new animation a Reduce Motion path that keeps the information as a 120ms opacity change.
- **Do** pair a game event with its feedback call (`feedback.tap`, `set`, `miss`) at the moment state changes, not when an animation ends.

### Don't:

- **Don't** add a hue outside the three inks and `destructive`: no separate brand tint, no gradients.
- **Don't** put the falling backdrop on a game screen or a dense list screen, or raise its opacity to where text over a card loses contrast.
- **Don't** put shadows on chrome; the only glow is the own-take glow.
- **Don't** add a bar, banner, or counter over the board; HUD content goes in the Dynamic Island ears (the bar elsewhere) or the strip under the HUD.
- **Don't** add hints, an on-board set count, or a "no set" button.
- **Don't** gate game state, input, or the lockout deadline on an animation callback.
- **Don't** tint native controls to fake an accent; leave the Switch in its system state colors.
