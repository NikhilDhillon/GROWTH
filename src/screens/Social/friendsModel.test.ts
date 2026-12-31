import { describe, expect, it } from "vitest";

import { friendGroups, inviteToken, nothingLoaded, plainSocialError, rankingFor, startingLift } from "./friendsModel";

const entry = (user_id: string, exercise_id: number, best: number) => ({ user_id, name: user_id, exercise_id, exercise_name: `Lift ${exercise_id}`, best_estimated_1rm: best, achieved_at: "2026-12-01" });
const friend = (id: string, patch: object) => ({ id, name: id, status: "accepted" as const, direction: "sent" as const, created_at: "2026-12-01", ...patch });

describe("Friends on phones", () => {
  it("ranks the strongest first and breaks ties by name", () => {
    expect(rankingFor([entry("b", 1, 200), entry("a", 1, 200), entry("c", 1, 250), entry("c", 2, 400)], 1).map((item) => item.user_id)).toEqual(["c", "a", "b"]);
  });
  it("opens on the lift most people share, then the one you train most", () => {
    const sessions = (id: number) => id === 3 ? 30 : 1;
    expect(startingLift([1, 2, 3], [entry("a", 2, 1), entry("b", 2, 1), entry("a", 1, 1)], sessions)).toBe(2);
    expect(startingLift([1, 2, 3], [], sessions)).toBe(3);
    expect(startingLift([], [], sessions)).toBeNull();
  });
  it("accepts a pasted link or a bare code", () => {
    expect(inviteToken("  abc123 ")).toBe("abc123");
    expect(inviteToken("Join me: https://example.test/?x=1&invite=ab%2B1#top")).toBe("ab+1");
  });
  it("separates requests that need an answer", () => {
    const groups = friendGroups([friend("Zed", { split_sync_status: "received", split_sync_request_id: "r1" }), friend("Amy", {}), friend("Pat", { status: "pending" })]);
    expect(groups.accepted.map((item) => item.id)).toEqual(["Amy", "Zed"]);
    expect(groups.asking.map((item) => item.id)).toEqual(["Zed"]);
    expect(groups.pending.map((item) => item.id)).toEqual(["Pat"]);
  });
  it("keeps plumbing out of errors and unknown apart from empty", () => {
    expect(plainSocialError("TypeError: Network request failed")).toBe("Check your connection and try again.");
    expect(plainSocialError("Friend invites need the Supabase social schema update.")).not.toContain("Supabase");
    expect(plainSocialError("This invite has expired.")).toBe("This invite has expired.");
    expect(nothingLoaded({ friends: [], invites: [], leaderboard: [] })).toBe(true);
  });
});
