export const feedbackValues = ["", "dismissed", "seen", "similar"];
export const contributionStates = ["", "interested", "working", "submitted"];
export function normalizeActivity(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [url, row] of Object.entries(raw).slice(0, 500)) {
    if (
      !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(
        url,
      ) ||
      url.length > 250 ||
      !row ||
      typeof row !== "object"
    )
      continue;
    out[url] = {
      feedback: feedbackValues.includes(row.feedback) ? row.feedback : "",
      status: contributionStates.includes(row.status) ? row.status : "",
      prUrl:
        typeof row.prUrl === "string" &&
        /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(
          row.prUrl,
        )
          ? row.prUrl
          : "",
      updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : "",
    };
  }
  return out;
}
export function updateActivity(raw, change) {
  const rows = normalizeActivity(raw);
  if (
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(
      change.url,
    ) ||
    change.url.length > 250
  )
    throw Error("Invalid issue URL");
  if (!["feedback", "status", "prUrl"].includes(change.field))
    throw Error("Invalid contribution update");
  const old = rows[change.url] || {
    feedback: "",
    status: "",
    prUrl: "",
    updatedAt: "",
  };
  if (JSON.stringify(old) !== JSON.stringify(change.previous))
    throw Object.assign(
      Error("This issue changed in another session. Refresh and retry."),
      { localStatus: 409 },
    );
  const next = { ...old };
  if (
    (change.field === "feedback" && !feedbackValues.includes(change.value)) ||
    (change.field === "status" && !contributionStates.includes(change.value))
  )
    throw Error("Invalid selection");
  if (
    change.field === "prUrl" &&
    (typeof change.value !== "string" ||
      change.value.length > 250 ||
      (change.value &&
        !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(
          change.value,
        )))
  )
    throw Error("Enter a GitHub pull request URL");
  if (!rows[change.url] && Object.keys(rows).length >= 500)
    throw Error(
      "Feedback limit reached. Clear older feedback before adding more.",
    );
  next[change.field] = change.value;
  next.updatedAt = new Date().toISOString();
  if (!next.feedback && !next.status && !next.prUrl) delete rows[change.url];
  else rows[change.url] = next;
  return rows;
}
export function personalizeIssues(issues, raw) {
  const rows = normalizeActivity(raw),
    liked = new Set(
      Object.entries(rows)
        .filter(([, r]) => r.feedback === "similar")
        .map(([url]) => url.split("/").slice(0, 5).join("/")),
    );
  return issues
    .filter((i) => !["dismissed", "seen"].includes(rows[i.url]?.feedback))
    .map((item, n) => ({
      item,
      n,
      boost: liked.has(item.url.split("/").slice(0, 5).join("/")) ? 1 : 0,
    }))
    .sort((a, b) => b.boost - a.boost || a.n - b.n)
    .map((r) => r.item);
}
