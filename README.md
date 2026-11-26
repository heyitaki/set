# Set

An iOS set-finding card game for a group of friends, distributed through TestFlight. Solo modes, drills, a daily puzzle, challenges, and live multiplayer rooms.

## Layout

- `packages/core`: the rules engine (cards, seeded dealing, generators, replay validator, ordering, streaks). Shared by the app and the server.
- `apps/server`: Cloudflare Worker with D1, and the `RoomDO` Durable Object (partyserver) for multiplayer rooms.
- `apps/ota`: the hot-updater OTA Worker.
- `apps/mobile`: the Expo app (expo-router).
- `scripts/`: the room benchmark, the iOS end-to-end run, the CocoaPods check, `make-sounds.py`, which synthesizes the set and miss sounds, and `make-icon.ts`, which draws the app icon from the in-app logo.
- `docs/SETUP.md`: the owner's account, credential, and deploy steps.

## Requirements

Node 24, Xcode with the `iPhone 17 Pro` simulator, CocoaPods, a JDK (for the Firebase Auth emulator), and Maestro in `~/.maestro/bin` for `e2e:ios`.

## Commands

Run from the repo root.

- `npm run typecheck`, `npm run lint`, `npm run format`
- `npm test`: core, server, and mobile suites, one after another.
- `npm run bench:room`: the multiplayer latency benchmark against a local `wrangler dev`.
- `npm run e2e:ios`: builds the app, starts the local stack, and runs the Maestro flows on the simulator.

## Running locally

Debug builds use the Firebase Auth emulator and the Worker on `http://localhost:8787`. In three terminals:

```sh
npx firebase emulators:start --only auth --project demo-set
npm run dev -w @set/server
npm run ios -w @set/mobile
```

The first run needs a local database: `cd apps/server && npx wrangler d1 migrations apply DB --local`.
