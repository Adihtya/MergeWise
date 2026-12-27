export class RateLimit extends Error {
  constructor(until) {
    super("GitHub rate limit reached.");
    this.until = until;
  }
}

// A primary limit applies to one resource. Secondary limits pause the account.
export function githubClient(fetcher = fetch, now = Date.now, publicAuth) {
  const accounts = new Map();
  const cleanup = setInterval(() => {
    for (const [id, a] of accounts)
      if (
        !a.pending &&
        Math.max(a.core, a.search, a.graphql, a.all, a.lastFailure) + 3600000 <
          now()
      )
        accounts.delete(id);
  }, 60000);
  cleanup.unref();

  return async function requestGitHub(
    path,
    s,
    signal = AbortSignal.timeout(18000),
    query,
  ) {
    const id = s.user?.id ?? 0;
    const resource =
      path === "graphql"
        ? "graphql"
        : path.startsWith("search/")
          ? "search"
          : "core";
    if (!accounts.has(id))
      accounts.set(id, {
        core: 0,
        graphql: 0,
        search: 0,
        all: 0,
        lastFailure: 0,
        delay: 0,
        pending: 0,
        queues: Array.from({length: publicAuth ? 4 : 1}, () => Promise.resolve()),
        cursor: 0,
      });
    const a = accounts.get(id);
    // Public app reads share cooldowns across four lanes. User requests stay serial.
    const lane = a.cursor++ % a.queues.length;
    const previous = a.queues[lane];
    let release;
    a.queues[lane] = new Promise((resolve) => {
      release = resolve;
    });
    a.pending++;
    await previous;
    try {
      const until = Math.max(a.all, a[resource]);
      if (until > now()) throw new RateLimit(until);
      signal.throwIfAborted();
      const r = await fetcher("https://api.github.com/" + path, {
        ...(query ? { method: "POST", body: JSON.stringify({ query }) } : {}),
        headers: {
          ...(query ? { "Content-Type": "application/json" } : {}),
          "User-Agent": "MergeWise",
          ...(s.token ? { Authorization: "Bearer " + s.token } :
            publicAuth && /^(search\/issues\?|repos\/[\w.-]+\/[\w.-]+(?:\/readme|\/community\/profile)?$)/.test(path)
              ? { Authorization: publicAuth } : {}),
        },
        signal,
      });
      const exhausted = r.headers.get("x-ratelimit-remaining") === "0";
      const reset = Number(r.headers.get("x-ratelimit-reset")) * 1000;
      const retry = Number(r.headers.get("retry-after")) * 1000;
      const time = now();
      if (exhausted) a[resource] = reset > time ? reset + 1000 : time + 60000;
      if (r.ok) {
        const body = await r.json();
        if (
          resource === "graphql" &&
          body.errors?.some((e) => e.type === "RATE_LIMITED")
        ) {
          a.graphql = reset > time ? reset + 1000 : time + 60000;
          throw new RateLimit(a.graphql);
        }
        a.delay = 0;
        return body;
      }
      if (r.status === 403 || r.status === 429) {
        const message = (await r.json().catch(() => null))?.message || "";
        if (
          !exhausted &&
          r.status === 403 &&
          !retry &&
          !/rate limit|abuse detection/i.test(message)
        ) {
          const error = Error("GitHub denied access to this resource.");
          error.status = r.status;
          throw error;
        }
        if (!exhausted || /secondary rate limit/i.test(message)) {
          a.delay =
            retry > 0 ? retry : Math.min(900000, Math.max(60000, a.delay * 2));
          a.lastFailure = time;
          a.all = Math.max(time + a.delay, a[resource]);
        } else if (retry > 0) a[resource] = Math.max(a[resource], time + retry);
        throw new RateLimit(Math.max(a.all, a[resource]));
      }
      const error = Error(
        r.status === 422
          ? "GitHub could not run this search. Try fewer filters."
          : r.status === 401
            ? "Please sign out and reconnect GitHub."
            : "GitHub is unavailable (" + r.status + "). Please retry.",
      );
      error.status = r.status;
      throw error;
    } finally {
      a.pending--;
      release();
    }
  };
}
