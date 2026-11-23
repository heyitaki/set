import type { LocalResult } from "../db";

// Each test is a fresh device: new in-memory database, auth state, and modules.
// jest-expo's Babel leaves dynamic import() alone, so fresh modules need require().
/* eslint-disable @typescript-eslint/no-require-imports */
function device() {
  jest.resetModules();
  const db = require("../db") as typeof import("../db");
  const sync = require("../sync") as typeof import("../sync");
  const account = require("../account") as typeof import("../account");
  const { mockAuthState } =
    require("@react-native-firebase/auth") as typeof import("../../__mocks__/@react-native-firebase/auth");
  const auth =
    require("@react-native-firebase/auth") as typeof import("../../__mocks__/@react-native-firebase/auth");
  /* eslint-enable @typescript-eslint/no-require-imports */
  // Set after the requires, which can reinstall expo's own fetch.
  global.fetch = fakeServer as unknown as typeof fetch;
  account.startAccount();
  return { account, auth, db, sync, signIn: (uid: string | null) => mockAuthState.setUser(uid) };
}

const result = (id: string, uid: string | null): LocalResult => ({
  challengeId: null,
  durationMs: 9_000,
  events: [],
  id,
  localDate: "2026-11-20",
  meanMs: null,
  misses: 0,
  mode: "full",
  score: 9_000,
  seed: "full:ABCDEFGHJKMN",
  startedAt: id.charCodeAt(id.length - 1),
  uid,
});

type Upload = { token: string; ids: string[]; guest: boolean[] };
let uploads: Upload[];
/** Ids the fake server refuses to acknowledge (a failed batch write). */
let refuse: Set<string>;
/** Ids the fake server finds malformed: any batch holding one gets a 400, like the real one. */
let malformed: Set<string>;
let offline: boolean;

async function fakeServer(url: string, init: RequestInit) {
  if (offline) throw new TypeError("Network request failed");
  const token = (init.headers as Record<string, string>).Authorization.slice(7);
  if (url.endsWith("/me")) return Response.json({ username: token, usernameChangedAt: null });
  const { results } = JSON.parse(init.body as string) as {
    results: { id: string; guestUpload: boolean }[];
  };
  uploads.push({ token, ids: results.map((r) => r.id), guest: results.map((r) => r.guestUpload) });
  if (results.some((r) => malformed.has(r.id)))
    return Response.json({ error: "results_invalid" }, { status: 400 });
  return Response.json({ acked: results.map((r) => r.id).filter((id) => !refuse.has(id)) });
}

beforeEach(() => {
  uploads = [];
  refuse = new Set();
  malformed = new Set();
  offline = false;
});

test("guest results upload once, as guest uploads, on the device's first sign-in", async () => {
  const { db, sync, signIn } = device();
  db.saveResult(result("g1", null));
  db.saveResult(result("g2", null));
  expect(db.queuedResultIds()).toEqual([]);

  signIn("A");
  await sync.syncResults();
  expect(uploads).toEqual([{ token: "token-A", ids: ["g1", "g2"], guest: [true, true] }]);
  expect(db.queuedResultIds()).toEqual([]);

  await sync.syncResults();
  expect(uploads).toHaveLength(1);

  // A result played signed out after the import record exists stays local, for any account.
  signIn(null);
  db.saveResult(result("g3", null));
  signIn("B");
  await sync.syncResults();
  signIn("A");
  await sync.syncResults();
  expect(uploads).toHaveLength(1);
  expect(db.getResult("g3")).not.toBeNull();
});

// Each sign-in triggers a sync, and `await sync.syncResults()` waits for it (and runs one
// more), so a refused id can go out more than once while refused.

test("a partial failure retries only the unacknowledged ids", async () => {
  const { db, sync, signIn } = device();
  db.saveResult(result("g1", null));
  db.saveResult(result("g2", null));
  refuse.add("g2");

  signIn("A");
  await sync.syncResults();
  expect(db.queuedResultIds()).toEqual(["g2"]);

  refuse.clear();
  await sync.syncResults();
  expect(uploads[0].ids).toEqual(["g1", "g2"]);
  expect(uploads.slice(1).map((u) => u.ids)).toEqual(uploads.slice(1).map(() => ["g2"]));
  expect(db.queuedResultIds()).toEqual([]);
});

test("a row the server finds malformed is dropped, so later results still upload", async () => {
  const { db, sync, signIn } = device();
  signIn("M");
  await sync.syncResults();
  malformed.add("m1");
  db.saveResult(result("m1", "M"));
  db.saveResult(result("m2", "M"));
  await sync.syncResults();
  expect(db.queuedResultIds()).toEqual([]);
  expect(uploads.map((u) => u.ids)).toContainEqual(["m2"]);
});

test("a network error keeps the queue for the next trigger", async () => {
  const { db, sync, signIn } = device();
  db.saveResult(result("g1", null));
  offline = true;
  signIn("A");
  await sync.syncResults();
  expect(db.queuedResultIds()).toEqual(["g1"]);

  offline = false;
  await sync.syncResults();
  expect(db.queuedResultIds()).toEqual([]);
});

test("after A's partial import, B uploads nothing of it and A's retries resume when A returns", async () => {
  const { db, sync, signIn } = device();
  db.saveResult(result("g1", null));
  db.saveResult(result("g2", null));
  refuse.add("g2");
  signIn("A");
  await sync.syncResults();
  refuse.clear();
  const afterA = uploads.length;

  signIn("B");
  // B's own signed-in result is B's to upload; A's import is not.
  db.saveResult(result("b1", "B"));
  await sync.syncResults();
  expect(uploads.slice(afterA)).toEqual([{ token: "token-B", ids: ["b1"], guest: [false] }]);
  expect(db.queuedResultIds()).toEqual(["g2"]);

  signIn("A");
  await sync.syncResults();
  expect(uploads.slice(afterA + 1)).toEqual([{ token: "token-A", ids: ["g2"], guest: [true] }]);
  expect(db.queuedResultIds()).toEqual([]);
});

test("account deletion drops the queue, so a surviving Firebase user never re-uploads", async () => {
  const { account, auth, db, sync, signIn } = device();
  signIn("D");
  refuse.add("d1");
  db.saveResult(result("d1", "D"));
  await sync.syncResults();
  expect(db.queuedResultIds()).toEqual(["d1"]);

  // A failed Firebase deletion signs out instead, and says so.
  auth.deleteUser.mockRejectedValueOnce(new Error("network"));
  expect(await account.deleteAccount(async () => null)).toBe(false);
  expect(auth.signOut).toHaveBeenCalled();
  expect(db.queuedResultIds()).toEqual([]);

  uploads = [];
  refuse.clear();
  signIn("D");
  await sync.syncResults();
  expect(uploads).toEqual([]);
});

test("account deletion resolves true once Firebase deletes the user", async () => {
  const { account, auth, signIn } = device();
  signIn("E");
  expect(await account.deleteAccount(async () => null)).toBe(true);
  expect(auth.deleteUser).toHaveBeenCalled();
  expect(auth.signOut).not.toHaveBeenCalled();
});

test("a sync that throws does not stop later syncs", async () => {
  const { db, sync, signIn } = device();
  signIn("F");
  await sync.syncResults();
  jest.spyOn(db, "queuedResults").mockImplementationOnce(() => {
    throw new Error("corrupt row");
  });
  await expect(sync.syncResults()).rejects.toThrow("corrupt row");
  db.saveResult(result("f1", "F"));
  await sync.syncResults();
  expect(uploads.map((u) => u.ids)).toContainEqual(["f1"]);
});
