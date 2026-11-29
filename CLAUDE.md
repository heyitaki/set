# Set

## Commands

- `npm run typecheck`, `npm run lint`, `npm test` must pass at every commit. Run test suites one at a time, never in parallel: the server and mobile suites have timing-sensitive tests.
- Server tests use `@cloudflare/vitest-pool-workers`, which reads `apps/server/wrangler.jsonc`; `apps/server/vitest.config.ts` pins the test bindings. `apps/server/test-node/` holds the Node-side OTA tests (`vitest.node.config.ts`).
- Mobile tests use jest-expo; native modules are mocked under `apps/mobile/__mocks__/`.

## Conventions

- Identity constants (`DOMAIN`, `BUNDLE_ID`, Facebook ids) are duplicated in `apps/mobile/src/config.ts`, `apps/mobile/app.config.ts`, and the `vars` in `apps/server/wrangler.jsonc`. Change all three together, and `BUNDLE_ID` in `.github/app.env` with the bundle id. `DOMAIN` carries a path (`akshath.me/set`): the Worker strips it from requests (`basePath` in `apps/server/src/links.ts`) and serves the AASA file at the host root, and the app claims universal links for the host only.
- Room logic lives in the pure reducer (`apps/server/src/room/reducer.ts`); `RoomDO` only admits sockets, persists, and runs alarms. Mobile imports the room protocol types from it, type-only.
- `compatibility_date` in `apps/server/wrangler.jsonc` is pinned because the workerd bundled with vitest-pool-workers rejects later dates.
- Adding a native module: `npx expo prebuild`, `pod install`, then `node scripts/check-pods.mjs`.
- Never run `hot-updater init`; `docs/SETUP.md` covers the OTA setup.
- `.github/workflows/release.yml` ships a push to main as an OTA bundle when the iOS native fingerprint matches the newest TestFlight build's (tag `store/ios/<build>`), else as a TestFlight build. A file that changes the native build without changing a native package must be in `fingerprint.extraSources` in `apps/mobile/hot-updater.config.ts`, or its change ships OTA to builds that lack it. `gh workflow run release.yml -f store=true` forces a TestFlight build. Signing, secrets and the recovery for a red run are in the global `ios-release` skill. Never create or move `store/ios/*` tags by hand; delete one only as that skill's recovery says.
