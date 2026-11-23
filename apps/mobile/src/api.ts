import { idToken } from "./auth";
import { API_URL } from "./config";

/** A non-2xx reply; `code` is the server's `error` field. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly body: unknown,
  ) {
    super(`API ${status} ${code ?? ""}`.trim());
  }
}

/** `anonymous` skips the token, for the few unauthenticated routes (`GET /challenges/<id>`). */
type Options = { anonymous?: boolean; body?: unknown; method?: string; uid?: string };

/** JSON call with the Firebase ID token (spec Architecture). `uid` pins the account. */
export async function api<T>(
  path: string,
  { anonymous = false, body, method = "GET", uid }: Options = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (!anonymous) headers.Authorization = `Bearer ${await idToken(uid)}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(API_URL + path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
    method,
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error, data);
  return data as T;
}
