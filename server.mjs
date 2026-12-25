import { externalAcceptance } from "./acceptance.mjs";
import { linkedPRs, validIssue } from "./linked.mjs";
import { githubClient, RateLimit } from "./github.mjs";
import { detect, frameworks } from "./detect.mjs";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
const {
  GITHUB_CLIENT_ID: id,
  GITHUB_CLIENT_SECRET: secret,
  PORT = 4173,
} = process.env;
const origin = process.env.APP_URL || "http://localhost:" + PORT;
const db = new DatabaseSync(process.env.MERGEWISE_DB || "mergewise.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS profiles (id INTEGER PRIMARY KEY,data TEXT)",
);
function readProfile(id) {
  return JSON.parse(
    db.prepare("SELECT data FROM profiles WHERE id=?").get(id)?.data || "null",
  );
}
const sessions = new Map(),
  cache = new Map();
const key = () => randomBytes(32).toString("hex");
setInterval(() => {
  for (const map of [sessions, cache])
    for (const [k, v] of map) if (v.until < Date.now()) map.delete(k);
}, 60000).unref();
async function cached(k, ttl, load) {
  if (cache.get(k)?.until > Date.now()) return cache.get(k).value;
  const value = load();
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(k, { value, until: Date.now() + ttl });
  try {
    return await value;
  } catch (e) {
    cache.delete(k);
    throw e;
  }
}
async function github(path, s, ttl = 300000) {
  return cached((s.user?.id || 0) + path, ttl, () => requestGitHub(path, s));
}
const requestGitHub = githubClient();
const clean = (x) =>
  String(x || "")
    .replace(/[^\p{L}\p{N} .#+_-]/gu, " ")
    .trim()
    .slice(0, 100);
const languages = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Rust",
  "Go",
  "Java",
  "Ruby",
  "C++",
  "C",
  "C#",
  "Swift",
  "Kotlin",
  "PHP",
  "Dart",
  "Scala",
  "CSS",
  "HTML",
  "Shell",
];
function issue(i) {
  return {
    repo: i.repository_url.split("/").slice(-2).join("/"),
    number: i.number,
    title: i.title,
    labels: i.labels.map((l) => l.name),
    comments: i.comments,
    date: i.created_at,
    assigned: i.assignees.length,
    body: (i.body || "").slice(0, 6000),
    url: i.html_url,
  };
}
async function search(p, s) {
  const tech = p.getAll("tech").map(clean).filter(Boolean).slice(0, 5);
  const page = Math.min(50, Math.max(1, +p.get("page") || 1));
  const type = {
    Bug: "bug",
    Feature: "enhancement",
    Documentation: "documentation",
  }[p.get("type")];
  const age = +p.get("age");
  const base = [
    "is:public is:issue is:open archived:false",
    clean(p.get("q")),
    p.has("free") ? "no:assignee" : "",
    p.has("first") ? 'label:"good first issue"' : "",
    type ? "label:" + type : "",
    age > 0 && age <= 365
      ? "created:>=" + new Date(Date.now() - age * 86400000).toISOString()
      : "",
  ];
  const sort =
    { Updated: "updated", Discussion: "comments" }[p.get("sort")] || "created";
  let limited;
  const responses = await Promise.all(
    (tech.length ? tech : [""]).map(async (t) => {
      const match = !t
        ? ""
        : languages.includes(t)
          ? 'language:"' + t + '"'
          : '"' + t + '" in:title,body';
      const query = new URLSearchParams({
        q: [...base, match].filter(Boolean).join(" "),
        sort,
        order: sort === "comments" ? "asc" : "desc",
        per_page: 20,
        page,
      });
      try {
        return { ...(await github("search/issues?" + query, s, 90000)), t };
      } catch (e) {
        if (!(e instanceof RateLimit)) throw e;
        limited = e;
        return null;
      }
    }),
  );
  const results = responses.filter(Boolean);
  if (!results.length) throw limited;
  const all = new Map();
  for (const r of results)
    for (const i of r.items) {
      if (!all.has(i.id))
        all.set(i.id, { ...issue(i), updated: i.updated_at, matches: [] });
      if (r.t) all.get(i.id).matches.push(r.t);
    }
  const candidates = [...all.values()];
  let starUnavailable = false;
  const repositories = [...new Set(candidates.map((i) => i.repo))];
  const stars = new Map();
  const languagesByRepo = new Map();
  if (s.token) {
    for (let offset = 0; offset < repositories.length; offset += 40) {
      const batch = repositories.slice(offset, offset + 40);
      const query =
        "query {" +
        batch
          .map((repo, index) => {
            const [owner, name] = repo.split("/");
            return `r${index}: repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}) { stargazerCount primaryLanguage { name } }`;
          })
          .join("\n") +
        "}";
      try {
        const response = await cached(
          s.user.id + "/stars/" + batch.join(","),
          1800000,
          () => requestGitHub("graphql", s, undefined, query),
        );
        batch.forEach((repo, index) => {
          const alias = "r" + index;
          const value = response.data?.[alias];
          if (
            !value ||
            !Number.isFinite(value.stargazerCount) ||
            response.errors?.some((e) => !e.path || e.path[0] === alias)
          ) {
            starUnavailable = true;
            return;
          }
          stars.set(repo, value.stargazerCount);
          languagesByRepo.set(repo, value.primaryLanguage?.name || "");
        });
      } catch (e) {
        starUnavailable = true;
        if (e instanceof RateLimit) limited = e;
      }
    }
  } else {
    for (const repo of repositories) {
      try {
        const metadata = await github("repos/" + repo, s, 1800000);
        if (!Number.isFinite(metadata.stargazers_count))
          throw Error("Unknown star count");
        stars.set(repo, metadata.stargazers_count);
        languagesByRepo.set(repo, metadata.language || "");
      } catch (e) {
        starUnavailable = true;
        if (e instanceof RateLimit) limited = e;
      }
    }
  }
  const items = candidates
    .filter((i) => stars.get(i.repo) >= 1000)
    .map((i) => ({ ...i, repo_language: languagesByRepo.get(i.repo) }))
    .sort((a, b) =>
      sort === "comments"
        ? a.comments - b.comments
        : Date.parse(b[sort === "updated" ? "updated" : "date"]) -
          Date.parse(a[sort === "updated" ? "updated" : "date"]),
    );
  return {
    items,
    more: page < 50 && results.some((r) => r.total_count > 20 * page),
    retryAt: limited?.until,
    partial: starUnavailable || results.some((r) => r.incomplete_results),
  };
}
async function insights(repo, s, selected) {
  const keys = selected?.split(",");
  const want = (k) => !keys || keys.includes(k);
  const get = (x) => github("repos/" + repo + "/" + x, s, 1800000);
  const [issues, prs] = await Promise.all([
    want("response")
      ? get("issues?state=closed&sort=updated&per_page=100")
      : [],
    want("review") || want("merge")
      ? get("pulls?state=closed&sort=updated&per_page=50")
      : [],
  ]);
  const closed = issues.filter((i) => !i.pull_request),
    merged = prs.filter((i) => i.merged_at);
  const duration = (a, b) => (Date.parse(b) - Date.parse(a)) / 36e5;
  const stats = (a) => {
    a.sort((x, y) => x - y);
    return {
      n: a.length,
      h: a.length
        ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
        : null,
    };
  };
  const team = (c) =>
    ["MEMBER", "OWNER", "COLLABORATOR"].includes(c.author_association) &&
    c.user?.type === "User";
  const sample = prs
    .filter((p) => !team(p) && p.user?.type === "User")
    .slice(0, 5);
  const reports = closed
    .filter((i) => !team(i) && i.user?.type === "User")
    .slice(0, 5);
  const responses = await Promise.all(
    reports.map(async (i) => {
      if (!i.comments) return null;
      const comments = await get(
        "issues/" + i.number + "/comments?per_page=100",
      );
      const first = comments.find((c) => team(c) && c.user.id !== i.user.id);
      return first ? duration(i.created_at, first.created_at) : null;
    }),
  );
  const first = await Promise.all(
    (want("review") ? sample : []).map(async (p) => {
      const reviews = await get("pulls/" + p.number + "/reviews?per_page=100");
      const r = reviews.find(
        (c) => team(c) && c.user.id !== p.user.id && c.submitted_at,
      );
      return r ? duration(p.created_at, r.submitted_at) : null;
    }),
  );
  return {
    response: stats(responses.filter((x) => x !== null)),
    reports: reports.length,
    closure: stats(closed.map((i) => duration(i.created_at, i.closed_at))),
    merge: stats(merged.map((i) => duration(i.created_at, i.merged_at))),
    review: stats(first.filter((x) => x !== null)),
    sample: sample.length,
    total: prs.length,
    external: externalAcceptance(prs),
  };
}
const files = {
  "/": ["public/index.html", "text/html"],
  "/app.js": ["public/app.js", "text/javascript"],
  "/style.css": ["public/style.css", "text/css"],
  "/markdown.js": [
    "node_modules/markdown-it/dist/browser/markdown-it.umd.min.js",
    "text/javascript",
  ],
  "/icons.js": [
    "node_modules/lucide/dist/umd/lucide.min.js",
    "text/javascript",
  ],
  "/explanations.mjs": ["explanations.mjs", "text/javascript"],
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, origin),
      path = url.pathname,
      p = url.searchParams;
    const send = (x) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(x));
    };
    const redirect = (x) => {
      res.writeHead(302, { location: x });
      res.end();
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' https://avatars.githubusercontent.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    );
    try {
      if (Object.hasOwn(files, path)) {
        const [file, mime] = files[path];
        res.setHeader("Content-Type", mime + "; charset=utf-8");
        return res.end(await readFile(file));
      }
      const sid = req.headers.cookie?.match(/(?:^|; )mw=([a-f0-9]+)/)?.[1];
      const s = sessions.get(sid) || {};
      function session(obj) {
        sessions.delete(sid);
        const k = key();
        sessions.set(k, { ...obj, until: Date.now() + 86400000 });
        res.setHeader(
          "Set-Cookie",
          "mw=" +
            k +
            "; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400" +
            (origin.startsWith("https:") ? "; Secure" : ""),
        );
      }
      if (path === "/login" && id && secret) {
        const state = key();
        session({ state });
        return redirect(
          "https://github.com/login/oauth/authorize?" +
            new URLSearchParams({
              client_id: id,
              state,
              redirect_uri: origin + "/callback",
            }),
        );
      }
      if (path === "/callback") {
        if (!s.state || s.state !== p.get("state") || !p.get("code"))
          return redirect("/?failed");
        delete s.state;
        const { access_token: token } = await (
          await fetch("https://github.com/login/oauth/access_token", {
            method: "POST",
            headers: { Accept: "application/json" },
            body: new URLSearchParams({
              client_id: id,
              client_secret: secret,
              code: p.get("code"),
              redirect_uri: origin + "/callback",
            }),
          })
        ).json();
        if (!token) return redirect("/?failed");
        const { login, id: uid } = await github("user", {
          token,
          user: { id: key() },
        });
        session({ token, user: { login, id: uid } });
        return redirect("/");
      }
      if (req.method === "POST") {
        if (req.headers.origin !== origin)
          throw Error("Open " + origin + " to save changes.");
        if (path === "/logout") {
          sessions.delete(sid);
          return send({});
        }
        if (path === "/linked") {
          if (!s.user) {
            res.statusCode = 401;
            return send({ error: "Sign in to check pull requests." });
          }
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 12000) {
              res.statusCode = 413;
              return send({ error: "Too many issues." });
            }
          }
          const refs = JSON.parse(body);
          if (
            !Array.isArray(refs) ||
            !refs.length ||
            refs.length > 40 ||
            !refs.every(validIssue)
          ) {
            res.statusCode = 400;
            return send({ error: "Invalid issue references." });
          }
          return send(
            await cached(s.user.id + "/linked/" + refs.join(","), 120000, () =>
              linkedPRs(refs, (query) =>
                requestGitHub("graphql", s, undefined, query),
              ),
            ),
          );
        }
        if (path === "/profile") {
          const fail = (status, error) => {
            res.statusCode = status;
            send({ error });
          };
          if (!s.user) return fail(401, "Sign in again to sync.");
          let data = "";
          req.setEncoding("utf8");
          for await (const c of req) {
            data += c;
            if (data.length > 2000000) return fail(413, "Profile too large");
          }
          const change = JSON.parse(data);
          if (change.account !== s.user.id)
            return fail(409, "Account changed. Reload MergeWise.");
          // No awaits between reading and updating the latest SQLite record.
          const profile = readProfile(s.user.id) || { tech: [], saved: [] };
          if (change.action === "bookmark") {
            const { url, issue } = change;
            if (typeof url !== "string" || (issue && issue.url !== url))
              return fail(400, "Invalid bookmark.");
            profile.saved = profile.saved.filter((i) => i.url !== url);
            if (issue) profile.saved.unshift(issue);
          } else if (
            change.action === "search" ||
            change.action === "developer"
          ) {
            if (!Array.isArray(change.tech) || !change.prefs)
              return fail(400, "Invalid preferences.");
            if (change.action === "developer") {
              if (
                JSON.stringify(change.previous) !==
                JSON.stringify(profile.developer ?? null)
              )
                return fail(
                  409,
                  "Profile changed elsewhere. Reload before editing again.",
                );
              profile.developer = change.developer;
            }
            profile.tech = change.tech;
            profile.prefs = change.prefs;
          } else return fail(400, "Reload MergeWise to update your profile.");
          const result = JSON.stringify(profile);
          if (result.length > 2000000) return fail(413, "Profile too large");
          db.prepare("INSERT OR REPLACE INTO profiles VALUES (?,?)").run(
            s.user.id,
            result,
          );
          return send(
            change.action === "search" ? {} : { saved: profile.saved },
          );
        }
      }
      if (path === "/me")
        return send({
          enabled: !!(id && secret),
          user: s.user,
          profile: s.user ? readProfile(s.user.id) : null,
        });
      if (path === "/issue") {
        const body = await req.text();
        const data = JSON.parse(body);
        const ref = data.ref;
        const s = sessions.get(req.headers.cookie?.match(/(?:^|; )mw=([a-f0-9]+)/)?.[1]) || {};
        try {
          // Parse issue reference: org/repo#number
          const [owner, name, number] = ref.split(/[\/#]/);
          if (!owner || !name || !number) return send({ error: "Invalid issue reference" });

          // Get issue data from search results
          const issueData = await github(`search/issues?q=repo:${owner}/${name}+is:issue+is:open+number:${number}`, s, 90000);
          if (!issueData?.items?.length) return send({ error: "Issue not found" });
          const i = issueData.items[0];

          // Build issue data structure
          const issue = {
            repo: i.repository_url.split("/").slice(-2).join("/"),
            number: i.number,
            title: i.title,
            body: i.body || "",
            labels: i.labels.map((l) => l.name),
            comments: i.comments,
            date: i.created_at,
            assigned: i.assignees.length,
            url: i.html_url,
          };

          // Get linked PRs and claims
          const linked = await linkedPRs([ref], async (query) => {
            return github(`graphql`, s, 30000)(query);
          });

          const claims = linked.length > 0 ? linked[0]?.claims : [];

          // Get repository insights (lazy load)
          const repo = `${owner}/${name}`;
          const insights = await insights(repo, s);

          return send({
            success: true,
            issue,
            linkedPrs: linked.length > 0 ? linked[0] : null,
            claims,
            insights,
          });
        } catch (e) {
          console.error("Issue handler error:", e);
          send({ error: "Failed to fetch issue data" });
        }
        return;
      }
      if (path === "/detect" && s.user) {
        const stack = await cached(s.user.id + "/detect", 1800000, async () => {
          const repos = await github(
            "users/" + s.user.login + "/repos?sort=pushed&per_page=100",
            s,
          );
          const signal = AbortSignal.timeout(10000);
          return detect(repos, (path) => requestGitHub(path, s, signal));
        });
        return send(stack);
      }
      if (path === "/search") return send(await search(p, s));
      if (
        path === "/insights" &&
        /^[\w-]+\/[\w.-]+$/.test(p.get("repo")) &&
        !p.get("repo").includes("..")
      )
        return send(await insights(p.get("repo"), s, p.get("metrics")));
      res.statusCode = 404;
      send({ error: "Not found" });
    } catch (e) {
      if (path === "/callback")
        return redirect(
          e instanceof RateLimit ? "/?loginRetry=" + e.until : "/?failed",
        );
      if (e instanceof RateLimit) {
        res.statusCode = 429;
        res.setHeader(
          "Retry-After",
          Math.max(1, Math.ceil((e.until - Date.now()) / 1000)),
        );
        return send({ error: e.message, retryAt: e.until });
      }
      res.statusCode = 502;
      send({ error: e.message });
    }
  })
  .listen(PORT, "127.0.0.1", () => console.log(origin));
