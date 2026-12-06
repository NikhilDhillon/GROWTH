import type { ExerciseScorePoint } from "@/types";

/** Points a session must clear the recent average by to count as "Improved", or fall short by to read "under". */
export const verdictMarginPoints = 2.5;
/** How many earlier sessions in the same exercise/equipment context make up "recent". */
export const verdictRecentSessions = 3;

const strengthWeight = 0.45;
const volumeWeight = 0.35;
const resistanceWeight = 0.2;

export type SessionVerdictKind = "first" | "new_best" | "improved" | "steady" | "under";

export type SessionVerdict = {
  kind: SessionVerdictKind;
  /** Change against the recent average on the per-set scale; 0 for a first session. */
  pointChange: number;
  /** How many earlier sessions the recent average used (0 to 3). */
  comparedSessions: number;
  newBest: boolean;
};

type VerdictPoint = Pick<ExerciseScorePoint, "sessionId" | "date" | "estimated1RM" | "failureVolume" | "fatigueResistance" | "workingSets">
  & Partial<Pick<ExerciseScorePoint, "baselineSessionId">>;

/**
 * Post-workout verdict for one exercise entry.
 *
 * "New best" is unchanged: the top set's e1RM beats every earlier session in the context.
 * Otherwise the session is scored on a per-set scale (same 45/35/20 weights as Performance
 * Points, but volume divided by working sets, so an extra set alone cannot lift it) and
 * compared with the average of up to the last 3 earlier sessions. It needs to clear that
 * average by the margin to say "Improved", and to fall short by the margin to say "under".
 * With 1 or 2 earlier sessions, the average uses those.
 */
export function sessionVerdict(current: VerdictPoint, priorInContext: VerdictPoint[]): SessionVerdict {
  const prior = [...priorInContext].sort((a, b) => a.date.localeCompare(b.date) || a.sessionId - b.sessionId);
  if (!prior.length) return { kind: "first", pointChange: 0, comparedSessions: 0, newBest: false };
  const priorBest = Math.max(...prior.map((point) => point.estimated1RM));
  const newBest = current.estimated1RM > priorBest + 1e-9;
  const recent = prior.slice(-verdictRecentSessions);
  const baseline = prior.find((point) => point.sessionId === current.baselineSessionId) ?? prior[0];
  const score = (point: VerdictPoint) => perSetScore(point, baseline);
  const scores = [current, ...recent].map(score);
  if (scores.some((value) => value === null)) {
    return { kind: newBest ? "new_best" : "steady", pointChange: 0, comparedSessions: recent.length, newBest };
  }
  const [currentScore, ...recentScores] = scores as number[];
  const average = recentScores.reduce((total, value) => total + value, 0) / recentScores.length;
  const pointChange = currentScore - average;
  const kind: SessionVerdictKind = newBest ? "new_best"
    : pointChange >= verdictMarginPoints ? "improved"
      : pointChange <= -verdictMarginPoints ? "under"
        : "steady";
  return { kind, pointChange, comparedSessions: recent.length, newBest };
}

export function verdictMessage(verdict: SessionVerdict) {
  switch (verdict.kind) {
    case "first": return "First scored session.";
    case "new_best": return "New best estimated 1RM.";
    case "improved": return `Improved by ${verdict.pointChange.toFixed(1)} points on your recent average.`;
    case "under": return "A bit under your recent average.";
    case "steady": return "In line with your recent average.";
  }
}

export const verdictExplanation = `New best means your top set's estimated 1RM beat every earlier session on this exercise and machine. `
  + `Otherwise the session is compared with the average of your last ${verdictRecentSessions} sessions here (fewer if you have fewer), `
  + `using strength, volume per set and how well your sets held up, so an extra set alone doesn't count. `
  + `It takes ${verdictMarginPoints} points either way to say improved or under.`;

function perSetScore(point: VerdictPoint, baseline: VerdictPoint) {
  const sets = point.workingSets?.length ?? 0;
  const baselineSets = baseline.workingSets?.length ?? 0;
  if (!sets || !baselineSets) return null;
  const ratios = [
    point.estimated1RM / baseline.estimated1RM,
    (point.failureVolume / sets) / (baseline.failureVolume / baselineSets),
    point.fatigueResistance / baseline.fatigueResistance
  ];
  if (ratios.some((ratio) => !Number.isFinite(ratio) || ratio <= 0)) return null;
  return 100 * (strengthWeight * ratios[0] + volumeWeight * ratios[1] + resistanceWeight * ratios[2]);
}
