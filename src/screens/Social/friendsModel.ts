import type { Friend, LeaderboardEntry, SocialData } from "@/types";

/** Everyone's best for one lift, strongest first. */
export function rankingFor(entries: readonly LeaderboardEntry[], exerciseId: number) {
  return entries.filter((entry) => entry.exercise_id === exerciseId).sort((left, right) => right.best_estimated_1rm - left.best_estimated_1rm || left.name.localeCompare(right.name));
}

/** The lift to open on: the one most people here have done, then the one you train most. */
export function startingLift(eligible: readonly number[], entries: readonly LeaderboardEntry[], sessionsOf: (id: number) => number) {
  const people = (id: number) => new Set(entries.filter((entry) => entry.exercise_id === id).map((entry) => String(entry.user_id))).size;
  return [...eligible].map((id) => ({ id, people: people(id), sessions: sessionsOf(id) }))
    .sort((left, right) => right.people - left.people || right.sessions - left.sessions)[0]?.id ?? null;
}

/** An invite's code from whatever was pasted: the code by itself or the whole link. */
export function inviteToken(pasted: string) {
  const text = pasted.trim();
  const inLink = /[?&]invite=([^&#\s]+)/.exec(text)?.[1];
  if (!inLink) return text;
  try { return decodeURIComponent(inLink); } catch { return inLink; }
}

export function friendGroups(friends: readonly Friend[]) {
  const accepted = friends.filter((friend) => friend.status === "accepted").sort((left, right) => left.name.localeCompare(right.name));
  return { accepted, pending: friends.filter((friend) => friend.status === "pending"), asking: accepted.filter((friend) => friend.split_sync_status === "received" && friend.split_sync_request_id) };
}

export function splitLine(friend: Friend) {
  if (friend.split_sync_status === "synced") return "You share a weekly split";
  if (friend.split_sync_status === "sent") return "Waiting for them to accept your split";
  if (friend.split_sync_status === "received") return "Wants to share a weekly split";
  return null;
}

/** Nothing came back at all, which after an error means "we don't know", not "you have no friends". */
export function nothingLoaded(data: SocialData) {
  return !data.friends.length && !data.invites.length && !data.leaderboard.length;
}

/** What went wrong, without the plumbing. */
export function plainSocialError(message: string) {
  if (/network|fetch|timed? ?out|offline|connection/i.test(message)) return "Check your connection and try again.";
  if (/supabase|schema|rpc|phase \d|jwt/i.test(message)) return "Friends isn't available right now. Try again later.";
  return message;
}
