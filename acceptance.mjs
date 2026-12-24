// GitHub author associations approximate repository membership.
const outside = new Set([
  "NONE",
  "FIRST_TIMER",
  "FIRST_TIME_CONTRIBUTOR",
  "CONTRIBUTOR",
]);

export function externalAcceptance(prs) {
  const eligible = prs.filter(
    (pr) =>
      pr.state === "closed" &&
      pr.user?.type === "User" &&
      outside.has(pr.author_association),
  );
  const total = eligible.length;
  const merged = eligible.filter((pr) => pr.merged_at).length;
  return {
    total,
    merged,
    percent: total >= 3 ? Math.round((1000 * merged) / total) / 10 : null,
  };
}
