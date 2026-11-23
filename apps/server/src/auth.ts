import {
  createRemoteJWKSet,
  decodeJwt,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from "jose";
import type { Env } from "./index";

const GOOGLE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// Module scope so the key set and jose's key cache live as long as the isolate.
let googleKeys: JWTVerifyGetKey | undefined;

/**
 * Verifies a Firebase ID token and returns its uid, or null when it is not acceptable.
 * `keys` overrides Google's JWKS (tests sign with a local RS256 key).
 */
export async function verifyIdToken(
  token: string,
  env: Pick<Env, "AUTH_EMULATOR" | "FIREBASE_PROJECT_ID">,
  keys?: JWTVerifyGetKey,
): Promise<string | null> {
  const audience = env.FIREBASE_PROJECT_ID;
  const issuer = `https://securetoken.google.com/${audience}`;
  let payload: JWTPayload;
  try {
    if (env.AUTH_EMULATOR === "true") {
      // The Auth emulator issues unsigned (alg: none) tokens, which jwtVerify always rejects.
      payload = decodeJwt(token);
    } else {
      keys ??= googleKeys ??= createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
      ({ payload } = await jwtVerify(token, keys, { algorithms: ["RS256"], audience, issuer }));
    }
  } catch {
    return null;
  }
  // jwtVerify only checks exp/iat when present and never requires sub, so every claim is explicit here.
  const now = Math.floor(Date.now() / 1000);
  const { aud, exp, iat, iss, sub } = payload;
  if (aud !== audience || iss !== issuer) return null;
  if (typeof exp !== "number" || exp <= now) return null;
  if (typeof iat !== "number" || iat > now) return null;
  if (typeof sub !== "string" || sub === "") return null;
  return sub;
}

/** Returns the uid from the request's `Authorization: Bearer` token, or null. */
export async function authenticate(request: Request, env: Env): Promise<string | null> {
  const match = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "");
  return match ? verifyIdToken(match[1], env) : null;
}
