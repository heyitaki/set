import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { USERNAME_LOCK_MS } from "../src/users";
import { authHeader } from "./tokens";

const pick = (uid: string, username: unknown) =>
  exports.default.fetch("http://x/me/username", {
    method: "PUT",
    headers: authHeader(uid),
    body: JSON.stringify({ username }),
  });

const backdate = (uid: string, ms: number) =>
  env.DB.prepare("UPDATE users SET username_changed_at = username_changed_at - ? WHERE uid = ?")
    .bind(ms, uid)
    .run();

it("returns a null username before the first pick", async () => {
  const res = await exports.default.fetch("http://x/me", { headers: authHeader("fresh") });
  expect(await res.json()).toEqual({ uid: "fresh", username: null, usernameChangedAt: null });
});

it("validates length and characters after lowercasing", async () => {
  for (const bad of ["ab", "a".repeat(21), "has space", "dash-ed", "émile", "", 42, null]) {
    const res = await pick("v", bad);
    expect(res.status, String(bad)).toBe(400);
    expect(await res.json()).toEqual({ error: "username_invalid" });
  }
  const res = await pick("v", "Mixed_Case_01");
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ username: "mixed_case_01", usernameChangedAt: null });
});

it("rejects a malformed body", async () => {
  const res = await exports.default.fetch("http://x/me/username", {
    method: "PUT",
    headers: authHeader("v"),
    body: "{",
  });
  expect(res.status).toBe(400);
});

it("enforces case-insensitive uniqueness", async () => {
  expect((await pick("a", "taken")).status).toBe(200);
  const res = await pick("b", "TAKEN");
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "username_taken" });
});

it("starts the 30-day lock on the first change, not the first pick", async () => {
  expect((await pick("l", "first")).status).toBe(200);
  const change = await pick("l", "second");
  expect(change.status).toBe(200);
  const body = await change.json<{ usernameChangedAt: number }>();
  expect(body.usernameChangedAt).toBeGreaterThan(0);

  const locked = await pick("l", "third");
  expect(locked.status).toBe(409);
  expect(await locked.json()).toEqual({
    error: "username_locked",
    until: body.usernameChangedAt + USERNAME_LOCK_MS,
  });

  // Re-submitting the current name is a no-op even while locked.
  expect((await pick("l", "SECOND")).status).toBe(200);

  await backdate("l", USERNAME_LOCK_MS - 60_000);
  expect((await pick("l", "third")).status).toBe(409);
  await backdate("l", 60_000);
  expect((await pick("l", "third")).status).toBe(200);
  const me = await exports.default.fetch("http://x/me", { headers: authHeader("l") });
  expect(await me.json()).toMatchObject({ username: "third" });
});

it("frees the old name after a change", async () => {
  expect((await pick("c1", "oldname")).status).toBe(200);
  expect((await pick("c1", "newname")).status).toBe(200);
  expect((await pick("c2", "oldname")).status).toBe(200);
});
