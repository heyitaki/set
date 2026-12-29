import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";

const PROJECT = "demo-set";
const b64url = (v: object) =>
  btoa(JSON.stringify(v)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Standard Firebase claims for `uid`; pass `undefined` for a claim to drop it. */
export function claims(uid: string, overrides: JWTPayload = {}): JWTPayload {
  const now = Math.floor(Date.now() / 1000);
  const base: JWTPayload = {
    aud: PROJECT,
    exp: now + 3600,
    iat: now - 1,
    iss: `https://securetoken.google.com/${PROJECT}`,
    sub: uid,
    ...overrides,
  };
  return Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined));
}

/** An unsigned token shaped like the Firebase Auth emulator's. */
export function emulatorToken(uid: string, overrides?: JWTPayload): string {
  return `${b64url({ alg: "none", typ: "JWT" })}.${b64url(claims(uid, overrides))}.`;
}

export const authHeader = (uid: string, overrides?: JWTPayload) => ({
  Authorization: `Bearer ${emulatorToken(uid, overrides)}`,
});

/** A local RS256 key pair standing in for Google's securetoken JWKS. */
export async function rsaFixture() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" };
  return {
    keys: createLocalJWKSet({ keys: [jwk] }),
    sign: (payload: JWTPayload) =>
      new SignJWT(payload).setProtectedHeader({ alg: "RS256", kid: "test" }).sign(privateKey),
  };
}
