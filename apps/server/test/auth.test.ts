import { env, exports } from "cloudflare:workers";
import type { JWTPayload } from "jose";
import { describe, expect, it } from "vitest";
import { verifyIdToken } from "../src/auth";
import { claims, emulatorToken, rsaFixture } from "./tokens";

const prod = { AUTH_EMULATOR: "false", FIREBASE_PROJECT_ID: "demo-trios" };
const emu = { AUTH_EMULATOR: "true", FIREBASE_PROJECT_ID: "demo-trios" };
const now = () => Math.floor(Date.now() / 1000);

const badClaims: [string, JWTPayload][] = [
  ["missing exp", { exp: undefined }],
  ["missing sub", { sub: undefined }],
  ["empty sub", { sub: "" }],
  ["missing iat", { iat: undefined }],
  ["expired", { exp: now() - 1 }],
  ["iat in the future", { iat: now() + 60 }],
  ["wrong aud", { aud: "other-project" }],
  ["wrong iss", { iss: "https://securetoken.google.com/other-project" }],
];

describe("production branch (RS256)", async () => {
  const { keys, sign } = await rsaFixture();

  it("accepts a valid token", async () => {
    expect(await verifyIdToken(await sign(claims("u1")), prod, keys)).toBe("u1");
  });

  it.each(badClaims)("rejects %s", async (_, o) => {
    expect(await verifyIdToken(await sign(claims("u1", o)), prod, keys)).toBeNull();
  });

  it("rejects unsigned tokens and tokens signed by another key", async () => {
    expect(await verifyIdToken(emulatorToken("u1"), prod, keys)).toBeNull();
    const other = await rsaFixture();
    expect(await verifyIdToken(await other.sign(claims("u1")), prod, keys)).toBeNull();
  });
});

describe("emulator branch", () => {
  it("accepts an unsigned emulator token", async () => {
    expect(await verifyIdToken(emulatorToken("u1"), emu)).toBe("u1");
  });

  it.each(badClaims)("rejects %s", async (_, o) => {
    expect(await verifyIdToken(emulatorToken("u1", o), emu)).toBeNull();
  });

  it("rejects garbage", async () => {
    expect(await verifyIdToken("not-a-jwt", emu)).toBeNull();
  });
});

describe("middleware", () => {
  it("returns 401 without a valid bearer token", async () => {
    expect((await exports.default.fetch("http://x/me")).status).toBe(401);
    const bad = { Authorization: `Bearer ${emulatorToken("u1", { exp: undefined })}` };
    expect((await exports.default.fetch("http://x/me", { headers: bad })).status).toBe(401);
    expect(env.AUTH_EMULATOR).toBe("true");
  });
});
