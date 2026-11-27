# Product

<!-- impeccable:product-schema 1 -->

## Platform

ios

## Users

A private group of friends, installed through TestFlight only (no App Store listing). Skill is mixed: some are fluent set-finders who want speed and competition, others are newer to the game. Multiplayer happens about equally in the same room (each on their own phone, talking over the game) and remotely (apart, possibly on a call).

## Product Purpose

A real-time set-finding card game: 81 cards, four attributes with three values each, and three cards form a set when every attribute is all-same or all-different. It exists because the available apps have slow multiplayer or force an ad after every game. Success is friends choosing it whenever they want to play together, and games that feel instant and fair.

## Positioning

Fast, fair multiplayer with friends is the core; when design ideas conflict, the multiplayer experience wins. Solo modes, drills, the daily puzzle, challenges, and stats support it. No ads, no purchases, no public matchmaking.

## Operating Context

- Multiplayer rooms of 2-10 players joined by a 4-character code, link, or friend invite; optional teams; host starts and rematches. Claims are judged by the server in arrival order.
- Same-room play: the room supplies the social energy, and players glance at the board between conversations. Remote play: the app alone has to convey who just scored and keep the competition feeling live. Design must serve both without favoring one.
- Solo: full deck, 60 s and 3 min timed trials, find-all drill, is-it-a-set drill, third-card drill, a daily puzzle shared by everyone, and seeded challenges sent to friends.
- Guests can play solo and the daily; sign-in (Apple, Google, Facebook, email) is required for multiplayer, leaderboards, challenges, friends, and stats.

## Capabilities and Constraints

- iPhone and iPad, portrait only. Expo / React Native; Android may come later, so avoid iOS-only design dependencies where an equivalent exists.
- Card art is data: theme files in `src/themes/` (Classic default, Bold contrast) hold shape paths, colors, a colorblind palette with a corner letter per color, stripes, card background and shadow. Their values never change by hand; they are copied from the card-theme source (except the wave path, redrawn on request) and are the swap point for owner-supplied art.
- Cards are portrait at 1.55:1 with symbols stacked; the board picks 3 to 7 columns for the largest cards, at least 4 rows.
- Taps register on touch-down. Animations run on the UI thread and never hold game state: a set take pops and fades in about 250 ms while replacements deal in. Haptics: light on tap, a rising light-medium-heavy triple on a set, error on a miss. Short sounds on set and miss. Sounds and haptics are separate toggles, both on by default.
- A wrong claim locks the player out for 3 s (board dims with a countdown).
- No hints, no on-board set counter, and no "no set" button anywhere; find-all's "found n of k" is the one exception.
- Terminology: "set", "miss" (a wrong claim), "too slow" (a card was already taken), "room", "lobby", "daily", "challenge", "drill", "set type" (which attributes differ), "weakness profile".
- Undecided: whether newer players get any in-app way to learn the rules. The spec has no tutorial; mixed skill makes this an open question.

## Brand Commitments

- The app's display name is "Set", one config constant. The commercial game's original card art is not recreated; themes are data files the owner swaps.
- App icon: `assets/icon.png`. Sounds: `assets/sounds/`.

## Evidence on Hand

No testimonials, press, metrics, or user research exist. Do not invent player counts, quotes, or claims.

## Product Principles

1. Speed is fairness. Nothing may add latency or visual delay between a tap and its result, especially in multiplayer.
2. Respect the player's time: instant start, no friction, nothing standing between opening the app and playing.
3. The board belongs to the player. No hints or assistance that change how the game is played.
4. Serve both rooms: every multiplayer screen must work for players sitting together and for players apart.
5. Welcome newer players without slowing veterans down.

## Accessibility & Inclusion

- Colorblind mode: an alternate palette plus a corner letter per color, toggled in Settings.
- iOS Reduce Motion disables the animations.
- Sounds and haptics can each be turned off.
