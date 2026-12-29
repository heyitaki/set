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

interface Caller {
  /** When they last signed in on this device (epoch ms, by Firebase's clock, to the second), or null when the token does not say. */
  signedInAt: number | null;
  uid: string;
}

type AuthEnv = Pick<Env, "AUTH_EMULATOR" | "FIREBASE_PROJECT_ID">;

/**
 * Verifies a Firebase ID token and returns its uid, or null when it is not acceptable.
 * `keys` overrides Google's JWKS (tests sign with a local RS256 key).
 */
export async function verifyIdToken(
  token: string,
  env: AuthEnv,
  keys?: JWTVerifyGetKey,
): Promise<string | null> {
  return (await verifyCaller(token, env, keys))?.uid ?? null;
}

async function verifyCaller(
  token: string,
  env: AuthEnv,
  keys?: JWTVerifyGetKey,
): Promise<Caller | null> {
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
  const { aud, auth_time, exp, iat, iss, sub } = payload;
  if (aud !== audience || iss !== issuer) return null;
  if (typeof exp !== "number" || exp <= now) return null;
  if (typeof iat !== "number" || iat > now) return null;
  if (typeof sub !== "string" || sub === "") return null;
  return { signedInAt: typeof auth_time === "number" ? auth_time * 1000 : null, uid: sub };
}

/** Returns the caller from the request's `Authorization: Bearer` token, or null. */
export async function authenticate(request: Request, env: Env): Promise<Caller | null> {
  const match = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "");
  return match ? verifyCaller(match[1], env) : null;
}
