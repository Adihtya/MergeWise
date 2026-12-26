import { externalAcceptance } from "./acceptance.mjs";

// GitHub author associations approximate repository membership. These are
// heuristics supplied by GitHub, not an authoritative team roster.
export const TEAM_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const EXTERNAL_ASSOCIATIONS = new Set([
  "NONE",
  "FIRST_TIMER",
  "FIRST_TIME_CONTRIBUTOR",
  "CONTRIBUTOR",
]);

export function isHuman(actor) {
  return actor?.user?.type === "User";
}

export function isTeamMember(actor) {
  return isHuman(actor) && TEAM_ASSOCIATIONS.has(actor.author_association);
}

export function isExternalContributor(actor) {
  return isHuman(actor) && EXTERNAL_ASSOCIATIONS.has(actor.author_association);
}

export function durationHours(start, end) {
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return (b - a) / 36e5;
}

// Returns {n, h} for finite, non-negative durations. h is null when there are
// no observations, which keeps an empty/unavailable sample distinct from zero.
export function median(values) {
  if (!Array.isArray(values)) return { n: 0, h: null };
  const sorted = values
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, h: null };
  const middle = Math.floor(sorted.length / 2);
  const h =
    sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  return { n: sorted.length, h };
}

function firstTeamTimestamp(actor) {
  // Accept both GitHub REST snake_case fields used by MergeWise and camelCase
  // fields used in some test fixtures.
  const value = actor?.created_at ?? actor?.createdAt ?? actor?.submitted_at ?? actor?.submittedAt;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function firstTeamReplyDuration(issue, comments) {
  if (!issue || !Array.isArray(comments)) return null;
  const created = Date.parse(issue.created_at ?? issue.createdAt);
  if (!Number.isFinite(created)) return null;
  const authorId = issue.user?.id;
  let first = null;
  for (const comment of comments) {
    if (!isTeamMember(comment)) continue;
    if (authorId != null && comment.user?.id === authorId) continue;
    const time = firstTeamTimestamp(comment);
    if (time === null || time < created) continue;
    if (first === null || time < first) first = time;
  }
  return first === null ? null : (first - created) / 36e5;
}

export function firstTeamReviewDuration(pr, reviews) {
  if (!pr || !Array.isArray(reviews)) return null;
  const created = Date.parse(pr.created_at ?? pr.createdAt);
  if (!Number.isFinite(created)) return null;
  const authorId = pr.user?.id;
  let first = null;
  for (const review of reviews) {
    if (!isTeamMember(review)) continue;
    if (review.state === "PENDING") continue;
    if (authorId != null && review.user?.id === authorId) continue;
    const time = Date.parse(review.submitted_at);
    if (!Number.isFinite(time) || time < created) continue;
    if (first === null || time < first) first = time;
  }
  return first === null ? null : (first - created) / 36e5;
}

export function selectExternalReports(closedIssues, limit = 5) {
  if (!Array.isArray(closedIssues)) return [];
  return closedIssues
    .filter(
      (issue) =>
        issue?.state === "closed" &&
        !issue?.pull_request &&
        isExternalContributor(issue),
    )
    .slice(0, limit);
}

export function selectExternalPRs(closedPrs, limit = 5) {
  if (!Array.isArray(closedPrs)) return [];
  return closedPrs
    .filter((pr) => pr?.state === "closed" && isExternalContributor(pr))
    .slice(0, limit);
}

export function summarizeInsights({
  closedIssues = null,
  closedPrs = null,
  replyDurations = null,
  reviewDurations = null,
  reports = null,
  sample = null,
  context = null,
  partial = false,
} = {}) {
  const hasIssues = Array.isArray(closedIssues);
  const hasPrs = Array.isArray(closedPrs);
  const merged = hasPrs ? closedPrs.filter((pr) => pr?.merged_at) : null;
  const closureDurations = hasIssues
    ? closedIssues
        .map((issue) => durationHours(issue.created_at, issue.closed_at))
        .filter((value) => value !== null)
    : null;
  const mergeDurations = hasPrs
    ? merged
        .map((pr) => durationHours(pr.created_at, pr.merged_at))
        .filter((value) => value !== null)
    : null;
  return {
    response:
      hasIssues && Array.isArray(replyDurations)
        ? median(replyDurations)
        : null,
    reports: hasIssues && Number.isFinite(reports) ? reports : null,
    closure: hasIssues ? median(closureDurations) : null,
    merge: hasPrs ? median(mergeDurations) : null,
    review:
      hasPrs && Array.isArray(reviewDurations)
        ? median(reviewDurations)
        : null,
    sample: hasPrs && Number.isFinite(sample) ? sample : null,
    total: hasPrs ? closedPrs.length : null,
    mergeCount: hasPrs ? merged.length : null,
    external: hasPrs ? externalAcceptance(closedPrs) : null,
    context: context ?? null,
    partial: !!partial,
  };
}
