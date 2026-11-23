import { DOMAIN, SCHEME } from "./config";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// `https://<DOMAIN>/<kind>/<x>`, `<SCHEME>://<kind>/<x>`, or a bare `/<kind>/<x>` path,
// with an optional trailing slash and query or fragment (share sheets append tracking params).
const SHARED_LINK = new RegExp(
  `^(?:https://${escape(DOMAIN)}|${escape(SCHEME)}:/)?/([cru])/([^/?#]+)/?(?:[?#].*)?$`,
  "i",
);

/** The share URL for a challenge (req 15). */
export const challengeUrl = (id: string) => `https://${DOMAIN}/c/${id}`;
/** A player's profile link, also encoded in their QR code (req 28). */
export const profileUrl = (username: string) => `https://${DOMAIN}/u/${username}`;
/** The share URL for a room (req 17). */
export const roomUrl = (code: string) => `https://${DOMAIN}/r/${code}`;

/**
 * Maps an incoming URL to an app route. The three shared links (reqs 15, 17, 28) resolve
 * to `/c/<id>`, `/r/<code>`, and `/u/<username>` from either URL form; anything else
 * (dev links, plain routes) passes through for expo-router to match.
 */
export function linkPath(url: string): string {
  const m = SHARED_LINK.exec(url);
  return m ? `/${m[1].toLowerCase()}/${m[2]}` : url;
}
