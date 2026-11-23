import { track } from "./analytics";
import { api, ApiError } from "./api";

const MESSAGES: Record<string, string> = {
  accepted: "You're friends",
  not_found: "No player with that username",
  pending: "Request sent",
  self: "That's you",
  username_required: "Pick a username first",
};

/**
 * Sends a friend request by username, or accepts theirs if they asked first (req 28).
 * Resolves to the status line to show; never rejects.
 */
export async function addFriend(username: string): Promise<string> {
  try {
    const r = await api<{ status: string }>("/friends", { body: { username }, method: "POST" });
    track("friend_added");
    return MESSAGES[r.status] ?? r.status;
  } catch (e) {
    return (e instanceof ApiError && e.code && MESSAGES[e.code]) || "Couldn't add, try again";
  }
}
