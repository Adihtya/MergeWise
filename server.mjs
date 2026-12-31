import {issueURL,validateTech,validatePreferences,validateBookmark,readJSON,securityHeaders,createLimiter} from "./security.mjs";
import {normalizeActivity,updateActivity} from "./activity.mjs";
import {collectBalancedIssues} from "./balanced-issues.mjs";
import {discoverEligibility, discoverMinStars, previewItems} from "./preview.mjs";
import { publicCache } from "./public-cache.mjs";
import {
  firstTeamReplyDuration,
  firstTeamReviewDuration,
  median,
  selectExternalPRs,
  selectExternalReports,
  summarizeInsights,
} from "./insights.mjs";
import { linkedPRs, validIssue } from "./linked.mjs";
import { githubClient, RateLimit } from "./github.mjs";
import { detect, frameworks } from "./detect.mjs";
import {
  MAX_SAVED_SEARCHES,
  findSearchByName,
  normalizeSavedSearches,
  validateSearchName,
  validateSearchSettings,
} from "./searches.mjs";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createStore } from "./storage/index.mjs";
import { pathToFileURL } from "node:url";
const {
  GITHUB_CLIENT_ID: id,
  GITHUB_CLIENT_SECRET: secret,
  PORT = 4173,
} = process.env;
const origin = process.env.APP_URL || "http://localhost:" + PORT;
const backendOrigin = process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || origin;
for (const value of [origin, backendOrigin]) {
  const parsed = new URL(value);
  if (parsed.origin !== value || !["http:", "https:"].includes(parsed.protocol))
    throw Error("APP_URL and BACKEND_URL must be origins without paths.");
  if (process.env.RENDER && parsed.protocol !== "https:")
    throw Error("Hosted origins must use HTTPS.");
}
const splitHost = backendOrigin !== origin;
if (process.env.RENDER && ["APP_URL", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GCLOUD_PROJECT"].some((name) => !process.env[name]))
  throw Error("Render backend configuration is incomplete.");
if (process.env.RENDER && !process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
  throw Error("Render requires a backend Firestore credential.");
if (process.env.RENDER && process.env.MERGEWISE_STORAGE !== "firestore")
  throw Error("Render requires Firestore; local disk is ephemeral.");
const swoc = JSON.parse(await readFile(new URL("./data/swoc.json", import.meta.url), "utf8"));
const swocRepos = new Set(swoc.projects.map(p => p.repo));
const eligibleForDiscover = discoverEligibility(swoc.projects);
const store = await createStore();
const cache = new Map();
const key = () => randomBytes(32).toString("hex");
setInterval(() => {
  for (const map of [cache])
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
const guestGitHub = id && secret
  ? githubClient(fetch, Date.now, "Basic " + Buffer.from(id + ":" + secret).toString("base64"))
  : requestGitHub;
const sharedPublic = publicCache();
// One serialized public landing page. Never store user-specific or partial responses.
const guestFeeds = new Map();
let swocLanding;
function sendLanding(res, page) {
  res.setHeader("Content-Type", "application/json");
  res.end(page.body);
}
async function publicSearch(query, s) {
  // Only server-built public issue queries may enter this cache.
  if (!query.get("q").startsWith("is:public is:issue is:open archived:false"))
    throw Error("Public search scope required");
  query.sort();
  const result = await sharedPublic("issues:" + query, async () => {
    const response = await (s.token ? requestGitHub : guestGitHub)("search/issues?" + query, s);
    return {total_count: response.total_count, incomplete_results: response.incomplete_results,
      items: response.items.filter(i => !i.pull_request).map(i => ({
        id:i.id, repository_url:i.repository_url, number:i.number, title:i.title,
        labels:i.labels.map(l=>({name:l.name})), comments:i.comments,
        created_at:i.created_at, updated_at:i.updated_at, assignees:(i.assignees||[]).map(()=>({})),
        body:(i.body||"").slice(0,6000), html_url:i.html_url
      }))};
  });
  return {...result.value, stale:result.stale, updatedAt:result.updatedAt};
}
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
let issueIndex;
try { issueIndex=JSON.parse(await readFile(new URL("./data/issue-index.json",import.meta.url),"utf8")); }
catch { issueIndex={updatedAt:0,repos:[],failed:[]}; }
let indexDb;
if(process.env.MERGEWISE_STORAGE === "firestore") {
  const {getFirestore}=await import("firebase-admin/firestore");
  const {restoreIssueIndex}=await import("./issue-index-store.mjs");
  indexDb=getFirestore();
  try {issueIndex=await restoreIssueIndex(indexDb,issueIndex);}
  catch {console.error("Persistent public index unavailable; bundled snapshot remains available");}
}
const {saveIssueRepository}=await import("./issue-index-store.mjs");
let indexRows;
// Resume with the least recently checked repositories after a free-host restart.
const refreshOrder = issueIndex.repos.map((_,i)=>i);
const lastCheck = i => issueIndex.repos[i].updatedAt || issueIndex.updatedAt;
refreshOrder.sort((a,b)=>lastCheck(a)-lastCheck(b));
let indexCursor=0,indexRefreshing=false;
setInterval(async()=>{
  if(!process.env.RENDER || indexRefreshing || !issueIndex.repos.length)return;
  indexRefreshing=true;
  const slot=refreshOrder[indexCursor++ % refreshOrder.length], old=issueIndex.repos[slot];
  try {
    const headers={"User-Agent":"MergeWise",Authorization:"Basic "+Buffer.from(id+":"+secret).toString("base64")};
    const meta=await fetch("https://api.github.com/repos/"+old.repo,{headers,signal:AbortSignal.timeout(10000)});
    if(!meta.ok)return;
    const repository=await meta.json();
    if(repository.private || repository.archived){
      const next={...old,items:[],stars:0,updatedAt:Date.now()};
      if(indexDb)await saveIssueRepository(indexDb,next);
      issueIndex.repos[slot]=next;indexRows=undefined;return;
    }
    const rows=await collectBalancedIssues(old.repo,async path=>{
      const response=await fetch("https://api.github.com/"+path,{headers,signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error("GitHub unavailable");return response.json();
    });
    const checkedAt=Date.now();
    const items=rows.map(i=>({...issue(i),body:(i.body||"").slice(0,1500),updated:i.updated_at,repo_language:repository.language}));
    const next={...old,stars:repository.stargazers_count,language:repository.language,items,updatedAt:checkedAt,checkedAt};
    if(indexDb)await saveIssueRepository(indexDb,next);
    issueIndex.repos[slot]=next;indexRows=undefined;
  }catch {}finally {indexRefreshing=false;}
},10000).unref();
async function indexedFeed(p,winter) {
  const page=Math.min(1000,Math.max(1,Number(p.get("page"))||1));
  if (!indexRows) {
    indexRows = { discover: [], swoc: [], counts: { discover: 0, swoc: 0 } };
    for (const repo of issueIndex.repos) {
      const feed = swocRepos.has(repo.repo) ? "swoc" : "discover";
      if (feed === "discover" && (repo.swoc || !eligibleForDiscover(repo.repo, repo.stars))) continue;
      indexRows.counts[feed]++;
      const indexCheckedAt = repo.checkedAt || repo.updatedAt || issueIndex.updatedAt;
      for (const item of repo.items) {
        if (item.repo === repo.repo) indexRows[feed].push({ ...item, indexCheckedAt });
      }
    }
  }
  const feed = winter ? "swoc" : "discover";
  let rows = indexRows[feed];
  if(p.has("repo"))rows=rows.filter(i=>i.repo===p.get("repo"));
  const query=new URLSearchParams(p);
  if(p.get("mode")==="uncommented")query.set("free","1");
  const filtered=p.get("mode")==="uncommented"?rows.filter(i=>i.comments===0):rows;
  const items=previewItems(filtered,query,languages,Date.now(),11,(page-1)*10);
  return {items:items.slice(0,10),more:items.length>10,indexed:true,updatedAt:issueIndex.updatedAt,
    coverage:{repositories:p.has("repo") ? Number(rows.length > 0) : indexRows.counts[feed],
      issues:rows.length,failedRepositories:issueIndex.failed.length},
    stale:Date.now()-issueIndex.updatedAt>3600000};
}
const previewPools = publicCache({maxEntries:2, fresh:180000, stale:900000, copyForReader: pool => pool});
async function preview(p, winter) {
  const pool = await previewPools(winter ? "swoc" : "discover", async () => {
    const repos = winter ? [...swocRepos].slice(0,16) : [
      "microsoft/vscode","facebook/react","vercel/next.js","nodejs/node",
      "python/cpython","pandas-dev/pandas","rust-lang/rust","golang/go",
      "microsoft/TypeScript","vuejs/core","django/django","kubernetes/kubernetes",
    ];
    const groups = [];
    for (const repo of repos) {
      if (!groups.length || groups.at(-1).join(" ").length + repo.length > 172) groups.push([]);
      groups.at(-1).push("repo:" + repo);
    }
    const pages = await Promise.all(groups.map(group => guestGitHub("search/issues?" +
      new URLSearchParams({q:"is:public is:issue is:open archived:false "+group.join(" "),
        sort:"created",order:"desc",per_page:100,page:1}), {})));
    const rows = pages.flatMap(page=>page.items.filter(i=>!i.pull_request)
      .map(i=>({...issue(i),updated:i.updated_at || i.created_at})))
      .filter(i=>repos.includes(i.repo));
    const metadata = new Map();
    if (!winter) await Promise.all([...new Set(rows.map(i=>i.repo))].map(async repo => {
      const data = (await sharedPublic("public-repo:"+repo, async () => {
        const row = await guestGitHub("repos/"+repo,{});
        if(row.private) throw Error("Public repository required");
        return {stargazers_count:row.stargazers_count,language:row.language};
      })).value;
      if (!data.private && eligibleForDiscover(repo, data.stargazers_count)) metadata.set(repo,data.language);
    }));
    return rows.filter(i=>winter || metadata.has(i.repo)).map(i=>({...i,repo_language:metadata.get(i.repo)}));
  });
  return {items:previewItems(pool.value,p,languages),preview:true,more:true,
    stale:pool.stale,updatedAt:pool.updatedAt};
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
      ? "created:>=" + new Date(Date.now() - age * 86400000).toISOString().slice(0,10)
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
        return { ...(await publicSearch(query, s)), t };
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
        const response = (await sharedPublic("public-stars:" + batch.join(","),
          () => requestGitHub("graphql", s, undefined, query))).value;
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
    await Promise.all(repositories.map(async (repo) => {
      try {
        const metadata = (await sharedPublic("public-repo:" + repo, async () => {
          const row = await guestGitHub("repos/" + repo, s);
          if (row.private) throw Error("Public repository required");
          return {stargazers_count:row.stargazers_count, language:row.language};
        })).value;
        if (!Number.isFinite(metadata.stargazers_count))
          throw Error("Unknown star count");
        stars.set(repo, metadata.stargazers_count);
        languagesByRepo.set(repo, metadata.language || "");
      } catch (e) {
        starUnavailable = true;
        if (e instanceof RateLimit) limited = e;
      }
    }));
  }
  const items = candidates
    .filter((i) => eligibleForDiscover(i.repo, stars.get(i.repo)))
    .map((i) => ({ ...i, repo_language: languagesByRepo.get(i.repo) }))
    .sort((a, b) =>
      sort === "comments"
        ? a.comments - b.comments
        : Date.parse(b[sort === "updated" ? "updated" : "date"]) -
          Date.parse(a[sort === "updated" ? "updated" : "date"]),
    );
  return {
    items,
    coverage: {candidates:candidates.length, excludedByStars:candidates.filter(i=>stars.has(i.repo)&&stars.get(i.repo)<discoverMinStars).length,
      unknownRepositories:repositories.filter(repo=>!stars.has(repo)).length},
    more: page < 50 && results.some((r) => r.total_count > 20 * page),
    retryAt: limited?.until,
    partial: starUnavailable || results.some((r) => r.incomplete_results),
    stale: results.some(r=>r.stale),
    updatedAt: Math.min(...results.map(r=>r.updatedAt)),
  };
}
async function insights(repo, s, selected) {
  const requested =
    typeof selected === "string" && selected.trim()
      ? new Set(
          selected
            .split(",")
            .map((key) => key.trim())
            .filter(Boolean),
        )
      : null;
  const want = (key) => !requested || requested.has(key);
  const get = (x) => github("repos/" + repo + "/" + x, s, 1800000);
  const attempt = async (promise) => {
    try {
      return { value: await promise };
    } catch (e) {
      if (e instanceof RateLimit) throw e;
      return { error: e.message };
    }
  };
  const needIssues = want("response") || want("closure");
  const needPrs = want("review") || want("merge") || want("external");
  const wantContext = !requested || requested.has("context");
  const [issuesResult, prsResult, contextResult] = await Promise.all([
    needIssues
      ? attempt(get("issues?state=closed&sort=updated&per_page=100"))
      : Promise.resolve({ value: null }),
    needPrs
      ? attempt(get("pulls?state=closed&sort=updated&per_page=50"))
      : Promise.resolve({ value: null }),
    wantContext
      ? attempt(github("repos/" + repo, s, 1800000))
      : Promise.resolve({ value: null }),
  ]);
  const issues = needIssues
    ? Array.isArray(issuesResult.value)
      ? issuesResult.value
      : null
    : [];
  const prs = needPrs
    ? Array.isArray(prsResult.value)
      ? prsResult.value
      : null
    : [];
  const closed = Array.isArray(issues)
    ? issues.filter((i) => !i.pull_request)
    : null;
  let partial = !!(
    issuesResult.error ||
    prsResult.error ||
    contextResult.error
  );
  if (needIssues && !Array.isArray(issues)) partial = true;
  if (needPrs && !Array.isArray(prs)) partial = true;
  const reports =
    closed && want("response") ? selectExternalReports(closed, 5) : [];
  const sample =
    Array.isArray(prs) && want("review") ? selectExternalPRs(prs, 5) : [];
  const fetchItem = async (path) => {
    try {
      return await get(path);
    } catch (e) {
      if (e instanceof RateLimit) throw e;
      partial = true;
      return null;
    }
  };
  const replyDurations = await Promise.all(
    (closed && want("response") ? reports : []).map(async (issue) => {
      if (!(issue.comments > 0)) return null;
      const comments = await fetchItem(
        "issues/" + issue.number + "/comments?per_page=100",
      );
      return Array.isArray(comments)
        ? firstTeamReplyDuration(issue, comments)
        : null;
    }),
  );
  const reviewDurations = await Promise.all(
    (Array.isArray(prs) && want("review") ? sample : []).map(async (pr) => {
      const reviews = await fetchItem(
        "pulls/" + pr.number + "/reviews?per_page=100",
      );
      return Array.isArray(reviews)
        ? firstTeamReviewDuration(pr, reviews)
        : null;
    }),
  );
  const meta =
    contextResult.value && typeof contextResult.value === "object"
      ? contextResult.value
      : null;
  const activity = [];
  for (const item of [...(issues ?? []), ...(prs ?? [])]) {
    const time = Date.parse(
      item?.updated_at ?? item?.closed_at ?? item?.merged_at ?? "",
    );
    if (Number.isFinite(time)) activity.push(time);
  }
  for (const value of [meta?.pushed_at, meta?.updated_at]) {
    const time = Date.parse(value);
    if (Number.isFinite(time)) activity.push(time);
  }
  const recentActivity = activity.length
    ? new Date(Math.max(...activity)).toISOString()
    : null;
  const context = wantContext
    ? {
        stars: Number.isFinite(meta?.stargazers_count)
          ? meta.stargazers_count
          : null,
        language:
          typeof meta?.language === "string" && meta.language
            ? meta.language
            : null,
        openIssues: Number.isFinite(meta?.open_issues_count)
          ? meta.open_issues_count
          : null,
        pushedAt: Number.isFinite(Date.parse(meta?.pushed_at))
          ? meta.pushed_at
          : null,
        recentActivity,
      }
    : null;
  const summary = summarizeInsights({
    closedIssues: needIssues ? closed : null,
    closedPrs: needPrs ? prs : null,
    replyDurations:
      needIssues && closed
        ? replyDurations.filter((value) => value !== null)
        : null,
    reviewDurations:
      needPrs && Array.isArray(prs)
        ? reviewDurations.filter((value) => value !== null)
        : null,
    reports: needIssues && closed ? reports.length : null,
    sample: needPrs && Array.isArray(prs) ? sample.length : null,
    context,
    partial,
  });
  if (requested) {
    for (const metric of [
      "response",
      "reports",
      "closure",
      "review",
      "merge",
      "external",
      "sample",
    ])
      if (!requested.has(metric)) summary[metric] = null;
  }
  return summary;
}
const files = {
  "/": ["public/index.html", "text/html"],
  "/app.js": ["public/app.js", "text/javascript"],
  "/style.css": ["public/style.css", "text/css"],
  "/logo.svg": ["public/logo.svg", "image/svg+xml"],
  "/favicon.svg": ["public/favicon.svg", "image/svg+xml"],
  "/markdown.js": [
    "node_modules/markdown-it/dist/browser/markdown-it.umd.min.js",
    "text/javascript",
  ],
  "/icons.js": [
    "public/icons.js",
    "text/javascript",
  ],
  "/explanations.mjs": ["explanations.mjs", "text/javascript"],
  "/activity.mjs": ["activity.mjs", "text/javascript"],
  "/searches.mjs": ["searches.mjs", "text/javascript"],
  "/config.js": ["public/config.js", "text/javascript"],
  "/network.mjs": ["public/network.mjs", "text/javascript"],
  "/highlight.js": ["public/highlight.js", "text/javascript"],
};

const requestLimits=createLimiter();
const readRoutes=new Set(['/health','/login','/callback','/me','/repository-guide','/availability','/detect','/search','/swoc','/swoc/issues','/insights']);
const writeRoutes=new Set(['/session','/logout','/linked','/profile','/issue']);
export async function handler(req, res) {
  if (req.rawBody && !req.__mergewiseBody) {
    const { Readable } = await import("node:stream");
    const body = Readable.from([req.rawBody]);
    req[Symbol.asyncIterator] = body[Symbol.asyncIterator].bind(body);
    req.setEncoding = body.setEncoding.bind(body);
    req.__mergewiseBody = true;
  }
  securityHeaders(res,backendOrigin.startsWith('https:'));
  if(typeof req.url!=='string'||req.url.length>8192){res.statusCode=414;res.end('Request URL too long.');return;}
  let url;
  try{url=new URL(req.url,origin);}catch{res.statusCode=400;res.end('Invalid request URL.');return;}
  const path=url.pathname,p=url.searchParams;
  const send = (x) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(x));
  };
  const redirect = (x) => {
    res.writeHead(302, { location: splitHost && x.startsWith("/") ? origin + x : x });
    res.end();
  };
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' https://avatars.githubusercontent.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
  );
  if (splitHost && req.headers.origin) {
    res.setHeader("Vary", "Origin");
    if (req.headers.origin !== origin) {
      res.statusCode = 403;
      return send({ error: "Origin not allowed" });
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    if (req.method === "OPTIONS") {
      const headers = (req.headers["access-control-request-headers"] || "")
        .toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
      if (!["GET", "POST"].includes(req.headers["access-control-request-method"]) ||
          headers.some((x) => !["authorization", "content-type"].includes(x))) {
        res.statusCode = 403;
        return send({ error: "Preflight not allowed" });
      }
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.statusCode = 204;
      return res.end();
    }
  }
  try {
    const file=Object.hasOwn(files,path);
    if(!file&&!readRoutes.has(path)&&!writeRoutes.has(path)){res.statusCode=404;return send({error:'Not found'});}
    const allowed=file||path==='/health'?['GET','HEAD']:writeRoutes.has(path)?['POST']:['GET'];
    if(!allowed.includes(req.method)){res.statusCode=405;res.setHeader('Allow',allowed.join(', '));return send({error:'Method not allowed.'});}
    const client=req.socket?.remoteAddress||'unknown';
    if(!file&&path!=='/health')requestLimits.check('edge:'+client,5000);
    if(['/login','/callback','/session'].includes(path))requestLimits.check('auth:'+client,300);
    if(req.method==='POST' && req.headers.origin!==origin)throw Object.assign(Error('Origin not allowed.'),{localStatus:403});
    const bodyLimit=path==='/profile'?262144:path==='/linked'?12000:path==='/session'?1024:4096;
    if(req.method==='POST' && Number(req.headers['content-length'])>bodyLimit)throw Object.assign(Error('Request too large.'),{localStatus:413});
    if (path === "/health") return send({ ok: true });
    if (Object.hasOwn(files, path)) {
      const [file, mime] = files[path];
      res.setHeader("Content-Type", mime + "; charset=utf-8");
      return res.end(await readFile(file));
    }
    const landing = req.method === "GET" && path === "/swoc/issues" &&
      [...p].every(([key, value]) => (
        (key === "page" && value === "1") || (key === "mode" && value === "latest") ||
        (key === "sort" && value === "Newest") || (key === "type" && value === "All types") ||
        (key === "age" && value === "0") || (key === "q" && !value)
      ));
    if (landing && swocLanding?.until > Date.now())
      return sendLanding(res, swocLanding);
    const bearer = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const sid = bearer || req.headers.cookie?.match(
      /(?:^|; )__session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const storedSession = await store.getSession(sid);
    const s = storedSession?.kind === "handoff" ? {} : storedSession || {};
    if(['/repository-guide','/availability','/detect','/insights','/linked','/issue'].includes(path))requestLimits.check('cost:'+(s.user?.id||client),s.user?120:300);
    if(path==='/profile' && s.user)requestLimits.check('write:'+s.user.id,120);
    async function session(obj) {
      const k = key();
      await store.replaceSession(sid, k, {
        ...obj,
        until: Date.now() + (obj.state ? 600000 : 86400000),
      });
      res.setHeader(
        "Set-Cookie",
        "__session=" +
          k +
          "; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400" +
          (backendOrigin.startsWith("https:") ? "; Secure" : ""),
      );
    }
    if (path === "/login" && id && secret) {
      const challenge = p.get("challenge");
      if (splitHost && !/^[a-f0-9]{64}$/.test(challenge || "")) {
        res.statusCode = 400;
        return send({ error: "Start sign-in from the MergeWise frontend." });
      }
      const state = key();
      await session({ state, ...(splitHost ? { challenge } : {}) });
      return redirect(
        "https://github.com/login/oauth/authorize?" +
          new URLSearchParams({
            client_id: id,
            state,
            redirect_uri: backendOrigin + "/callback",
          }),
      );
    }
    if (path === "/callback") {
      if (!s.state || s.state !== p.get("state") || !p.get("code"))
        return redirect("/?failed");
      if (!(await store.consumeState(sid, s.state)))
        return redirect("/?failed");
      const { access_token: token } = await (
        await fetch("https://github.com/login/oauth/access_token", {
          method: "POST",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
          body: new URLSearchParams({
            client_id: id,
            client_secret: secret,
            code: p.get("code"),
            redirect_uri: backendOrigin + "/callback",
          }),
        })
      ).json();
      if (!token) return redirect("/?failed");
      const { login, id: uid } = await github("user", {
        token,
        user: { id: key() },
      });
      if(!Number.isSafeInteger(uid)||uid<=0||typeof login!=="string"||!/^[-\w]{1,100}$/.test(login))throw Error("Invalid GitHub identity.");
      if (splitHost) {
        const handoff = key();
        await store.replaceSession(undefined, handoff, {
          kind: "handoff", state: handoff, challenge: s.challenge,
          token, user: { login, id: uid }, until: Date.now() + 60000,
        });
        return redirect("/#auth=" + handoff);
      }
      await session({ token, user: { login, id: uid } });
      return redirect("/");
    }
    if (req.method === "POST") {
      if (req.headers.origin !== origin)
        throw Object.assign(Error("Open " + origin + " to save changes."), { localStatus: 403 });
      if (path === "/session" && splitHost) {
        const payload = await readJSON(req,1024);
        const { code, verifier } = payload || {};
        const { createHash } = await import("node:crypto");
        const handoff = typeof code === "string" && /^[a-f0-9]{64}$/.test(code) && await store.getSession(code);
        if (handoff?.kind !== "handoff" || !handoff.challenge || typeof verifier !== "string" || !/^[a-f0-9]{64}$/.test(verifier) ||
            createHash("sha256").update(verifier).digest("hex") !== handoff.challenge ||
            !(await store.consumeState(code, code))) {
          res.statusCode = 401;
          return send({ error: "Sign-in expired. Please try again." });
        }
        const token = key();
        await store.replaceSession(undefined, token, {
          token: handoff.token, user: handoff.user, until: Date.now() + 86400000,
        });
        return send({ token });
      }
      if (path === "/logout") {
        await store.deleteSession(sid);
        res.setHeader("Set-Cookie","__session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"+(backendOrigin.startsWith("https:")?"; Secure":""));
        return send({});
      }
      if (path === "/linked") {
        if (!s.user) {
          res.statusCode = 401;
          return send({ error: "Sign in to check pull requests." });
        }
        const refs = await readJSON(req,12000);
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
          await cached(s.user.id + "/linked/" + refs.join(","), 30000, () =>
            linkedPRs(refs, (query) =>
              requestGitHub("graphql", s, undefined, query),
            ),
          ),
        );
      }
      if (path === "/profile") {
        const fail = (status, error, code) => {
          throw Object.assign(Error(error), { localStatus: status, code });
        };
        if (!s.user) return fail(401, "Sign in again to sync.", "signed-out");
        const change = await readJSON(req,262144);
        if (!change || typeof change !== "object" || Array.isArray(change))
          return fail(400, "Invalid profile update.");
        if (change.account !== s.user.id)
          return fail(409, "Account changed. Reload MergeWise.");
        const result = await store.updateProfile(s.user.id, (profile) => {
          if (!Array.isArray(profile.tech)) profile.tech = [];
          if (!Array.isArray(profile.saved)) profile.saved = [];
          const prepareSearches = () => {
            const normalized = normalizeSavedSearches(profile.searches);
            profile.searches = normalized.searches.map(
              ({ id, name, settings, createdAt, updatedAt }) => ({
                id,
                name,
                settings,
                createdAt,
                updatedAt,
              }),
            );
            profile.searchesRevision =
              Number.isInteger(profile.searchesRevision) &&
              profile.searchesRevision >= 0
                ? profile.searchesRevision
                : 0;
          };
          const staleSearches = () =>
            fail(
              409,
              "Saved searches changed in another session. Refresh and try again.",
              "stale-searches",
            );
          const duplicateName = () =>
            fail(
              409,
              "A saved search with this name already exists.",
              "duplicate-search-name",
            );
          if(change.action === "activity") {
            try {profile.activity=updateActivity(profile.activity,change);}
            catch(error){return fail(error.localStatus||400,error.message);}
            return {activity:profile.activity};
          }
          if (change.action === "bookmark") {
            const { url, issue } = change;
            if (!issueURL(url) || (issue && (issue.url !== url || !validateBookmark(issue))))
              return fail(400, "Invalid bookmark.");
            profile.saved = profile.saved.filter((i) => i.url !== url);
            if (issue) { if(profile.saved.length>=200)return fail(400,"Bookmark limit reached (200)."); profile.saved.unshift(issue); }
          } else if (
            change.action === "search" ||
            change.action === "developer"
          ) {
            if (!validateTech(change.tech) || !validatePreferences(change.prefs))
              return fail(400, "Invalid preferences.");
            if (change.action === "developer") {
              if(change.developer!==null&&!validatePreferences(change.developer,true))return fail(400,"Invalid developer profile.");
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
          } else if (
            change.action === "search-create" ||
            change.action === "search-rename" ||
            change.action === "search-delete"
          ) {
            prepareSearches();
            if (change.revision !== profile.searchesRevision)
              return staleSearches();
            if (change.action === "search-create") {
              const name = validateSearchName(change.name);
              if (!name.ok) return fail(400, name.error, "invalid-search-name");
              const settings = validateSearchSettings(change.settings);
              if (!settings.ok)
                return fail(400, settings.error, "invalid-search-settings");
              if (findSearchByName(profile.searches, name.name))
                return duplicateName();
              if (profile.searches.length >= MAX_SAVED_SEARCHES)
                return fail(
                  400,
                  `You can save up to ${MAX_SAVED_SEARCHES} searches. Delete one before saving another.`,
                  "search-limit",
                );
              const now = new Date().toISOString();
              profile.searches.unshift({
                id: key().slice(0, 16),
                name: name.name,
                settings: settings.settings,
                createdAt: now,
                updatedAt: now,
              });
              profile.searchesRevision++;
            } else {
              if (
                typeof change.id !== "string" ||
                !/^[A-Za-z0-9_-]{1,64}$/.test(change.id)
              )
                return fail(400, "Invalid saved search.", "invalid-search-id");
              const index = profile.searches.findIndex(
                (item) => item.id === change.id,
              );
              if (index < 0)
                return fail(
                  409,
                  "That saved search no longer exists. Refresh and try again.",
                  "stale-searches",
                );
              if (change.action === "search-rename") {
                const name = validateSearchName(change.name);
                if (!name.ok)
                  return fail(400, name.error, "invalid-search-name");
                if (findSearchByName(profile.searches, name.name, change.id))
                  return duplicateName();
                profile.searches[index] = {
                  ...profile.searches[index],
                  name: name.name,
                  updatedAt: new Date().toISOString(),
                };
              } else {
                profile.searches.splice(index, 1);
              }
              profile.searchesRevision++;
            }
          } else return fail(400, "Reload MergeWise to update your profile.");
          const result = JSON.stringify(profile);
          if (result.length > 2000000) return fail(413, "Profile too large");

          if (change.action.startsWith("search-"))
            return {
              searches: profile.searches,
              searchesRevision: profile.searchesRevision,
              saved: profile.saved,
            };
          return change.action === "search" ? {} : { saved: profile.saved };
        });
        return send(result);
      }
    }
    if (path === "/me")
      return send({
        enabled: !!(id && secret),
        user: s.user,
        profile: s.user ? await store.readProfile(s.user.id) : null,
      });
    if(path === "/repository-guide") {
      const repo=p.get("repo");
      if(!/^[\w-]+\/[\w.-]+$/.test(repo||"")||repo.includes("..")){res.statusCode=400;return send({error:"Invalid repository"});}
      return send(await cached((s.user?.id||0)+"/guide/"+repo,1800000,async()=>{
        const get=async path=>{try{return await (s.token?requestGitHub:guestGitHub)(path,s);}catch(error){if(error.status===404)return null;throw error;}};
        const [meta,community,readme]=await Promise.all([get("repos/"+repo),get("repos/"+repo+"/community/profile"),get("repos/"+repo+"/readme")]);
        const safe=url=>{try {const u=new URL(url);return u.protocol==="https:"&&["github.com","raw.githubusercontent.com"].includes(u.hostname)?u.href:null;}catch{return null;}};
        const setup=readme?.encoding==="base64" ? Buffer.from(readme.content||"","base64").toString("utf8").slice(0,20000) : "";
        const section=setup.match(/(?:^|\n)#{1,3}[^\n]*(?:install|getting started|development|setup)[^\n]*\n([\s\S]*?)(?=\n#{1,3} |$)/i);
        return {repo,readme:safe(readme?.html_url),contributing:safe(community?.files?.contributing?.html_url),codeOfConduct:safe(community?.files?.code_of_conduct?.html_url),homepage:safe(meta?.homepage),setup:section?section[0].slice(0,4000):null};
      }));
    }
    if(path === "/availability") {
      const ref=p.get("ref");
      if(!validIssue(ref)||ref.includes("..")){res.statusCode=400;return send({error:"Invalid issue reference"});}
      return send(await cached((s.user?.id||0)+"/availability/"+ref,30000,async()=>{
        const [repo,number]=ref.split("#");
        let raw;
        if(s.token)raw=await requestGitHub("repos/"+repo+"/issues/"+number,s);
        else {
          const response=await fetch("https://api.github.com/repos/"+repo+"/issues/"+number,{headers:{"User-Agent":"MergeWise",...(id&&secret?{Authorization:"Basic "+Buffer.from(id+":"+secret).toString("base64")}: {})},signal:AbortSignal.timeout(10000)});
          if(!response.ok)throw Error("Could not check current issue status. Retry shortly.");raw=await response.json();
        }
        if(raw.pull_request)throw Error("Reference is a pull request");
        const links=s.token?await linkedPRs([ref],query=>requestGitHub("graphql",s,undefined,query)).catch(()=>null):null;
        return {state:raw.state,comments:raw.comments,assigned:raw.assignees?.length||0,checkedAt:Date.now(),linked:links?.[0]||null};
      }));
    }
    if (path === "/issue") {
      if (req.method !== "POST") {
        res.statusCode = 405;
        res.setHeader("Allow", "POST");
        return send({ error: "Method not allowed." });
      }
      const data = await readJSON(req,4096);
      const ref = data?.ref;
      if (!validIssue(ref) || ref.includes("..")) {
        res.statusCode = 400;
        return send({ error: "Invalid issue reference." });
      }
      const [owner, name, number] = ref.split(/[\/#]/);
      const repo = owner + "/" + name;
      const notFound = () => {
        res.statusCode = 404;
        return send({ error: "Issue not found." });
      };
      let raw;
      try {
        raw = await github(
          "repos/" + owner + "/" + name + "/issues/" + Number(number),
          s,
          300000,
        );
      } catch (e) {
        if (e instanceof RateLimit || e.status) {
          if (e.status === 404 || e.status === 410) return notFound();
          throw e;
        }
        // Fall back to the search API only if the REST request failed
        // without an HTTP response (for example a transient network error).
        const query = new URLSearchParams({
          q: "repo:" + repo + " is:issue is:open number:" + Number(number),
          per_page: "5",
        });
        const result = await github("search/issues?" + query, s, 90000);
        raw = Array.isArray(result?.items)
          ? result.items.find(
              (item) =>
                item.number === Number(number) &&
                item.repository_url?.endsWith("/" + repo),
            )
          : null;
      }
      if (!raw || raw.pull_request || !Number.isInteger(raw.number))
        return notFound();
      const issueData = {
        repo,
        number: raw.number,
        title: raw.title,
        body: (raw.body || "").slice(0, 6000),
        labels: Array.isArray(raw.labels)
          ? raw.labels
              .map((label) => (typeof label === "string" ? label : label?.name))
              .filter(Boolean)
          : [],
        comments: Number.isFinite(raw.comments) ? raw.comments : 0,
        date: raw.created_at,
        assigned: Array.isArray(raw.assignees) ? raw.assignees.length : 0,
        url: raw.html_url,
        state: raw.state,
      };
      const [linked, repoInsights] = await Promise.all([
        cached((s.user?.id || 0) + "/issue-linked/" + ref, 120000, () =>
          linkedPRs([ref], (query) =>
            requestGitHub("graphql", s, undefined, query),
          ),
        ).catch((e) => {
          if (e instanceof RateLimit) throw e;
          return null;
        }),
        insights(repo, s),
      ]);
      const link = Array.isArray(linked) ? (linked[0] ?? null) : null;
      return send({
        success: true,
        issue: issueData,
        linkedPrs: link,
        claims: link?.claims ?? null,
        insights: repoInsights,
      });
    }
    if (path === "/detect" && !s.user) { res.statusCode=401; return send({error:"Sign in to detect technologies."}); }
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
    if ((process.env.RENDER || process.env.MERGEWISE_INDEX === "1") && (path === "/search" || path === "/swoc/issues") && p.get("mode") !== "low") {
      if(path === "/swoc/issues" && p.has("repo") && !swocRepos.has(p.get("repo"))) {
        res.statusCode=400;return send({error:"Choose a repository from the official SWoC list."});
      }
      if(path === "/swoc/issues" && p.has("mode") && !["latest","uncommented"].includes(p.get("mode"))) {
        res.statusCode=400;return send({error:"Invalid SWoC issue filter."});
      }
      return send(await indexedFeed(p,path === "/swoc/issues"));
    }
    if (path === "/swoc") return send(swoc);
    if (path === "/swoc/issues") {
      const repo = p.get("repo");
      if (repo && !swocRepos.has(repo)) {
        res.statusCode = 400;
        return send({error: "Choose a repository from the official SWoC list."});
      }
      const page = Math.min(5000, Math.max(1, Number.parseInt(p.get("page"), 10) || 1));
      const mode = p.get("mode") || "latest";
      if (!["latest", "uncommented", "low"].includes(mode)) {
        res.statusCode = 400;
        return send({error:"Invalid SWoC issue filter."});
      }
      if (mode === "low" && !s.user) {
        res.statusCode = 401;
        return send({error:"Sign in to check competition signals."});
      }
      const tech = p.getAll("tech").map(clean).filter(Boolean).slice(0,5);
      const type = {Bug:"bug",Feature:"enhancement",Documentation:"documentation"}[p.get("type")];
      const age = Number(p.get("age"));
      const base = ["is:public is:issue is:open archived:false", clean(p.get("q")).slice(0,160),
        p.has("free") || mode !== "latest" ? "no:assignee" : "",
        p.has("first") ? 'label:"good first issue"' : "",
        type ? "label:"+type : "",
        age > 0 && age <= 365 ? "created:>="+new Date(Date.now()-age*86400000).toISOString().slice(0,10) : "",
        mode === "uncommented" ? "comments:0" : ""].filter(Boolean).join(" ");
      const sort = {Updated:"updated",Discussion:"comments"}[p.get("sort")] || "created";
      const matchTech = t => !t ? "" : languages.includes(t) ? 'language:"'+t+'"' : '"'+t+'" in:title,body';
      const groups = [];
      for (const ref of (repo ? [repo] : [...swocRepos])) {
        if (!groups.length || (base + " " + groups.at(-1).concat("repo:"+ref).join(" ")).length > 240) groups.push([]);
        groups.at(-1).push("repo:"+ref);
      }
      const batchSize = 2, perPage = 10;
      const tasks = groups.flatMap(group => (tech.length ? tech : [""]).map(t=>({group,t})));
      const windows = Math.ceil(tasks.length / batchSize);
      const offset = ((page - 1) % windows) * batchSize;
      const githubPage = Math.floor((page - 1) / windows) + 1;
      if (githubPage > 50) return send({items:[],more:false});
      let limited;
      const results = [];
      for (const {group,t} of tasks.slice(offset, offset + batchSize)) {
        if (res.destroyed) return;
        try { results.push({...await publicSearch(new URLSearchParams({q:[base,matchTech(t),...group].filter(Boolean).join(" "),sort,order:sort==="comments"?"asc":"desc",per_page:perPage,page:githubPage}),s),t}); }
        catch(e) { if (!(e instanceof RateLimit)) throw e; limited=e; break; }
      }
      if (!results.length && limited) throw limited;
      const found = new Map();
      for (const result of results) for (const row of result.items) {
        const item = issue(row);
        if (swocRepos.has(item.repo)) {
          if (!found.has(item.url)) found.set(item.url,{...item,updated:row.updated_at || row.created_at,matches:[]});
          if(result.t && !found.get(item.url).matches.includes(result.t)) found.get(item.url).matches.push(result.t);
        }
      }
      const feed = {items:[...found.values()].sort((a,b)=>sort==="comments"?a.comments-b.comments:Date.parse(sort==="updated"?b.updated:b.date)-Date.parse(sort==="updated"?a.updated:a.date)),
        more:page<5000 && (offset+batchSize<tasks.length || results.some(r=>githubPage*perPage<Math.min(r.total_count,1000))),
        stale:results.some(r=>r.stale),updatedAt:Math.min(...results.map(r=>r.updatedAt)),partial:results.some(r=>r.incomplete_results),...(limited?{retryAt:limited.until}: {})};
      if (landing && !limited && !feed.stale && !feed.partial && feed.items.length) {
        swocLanding = {
          body: Buffer.from(JSON.stringify(feed)),
          until: Math.min(Date.now() + 60000, feed.updatedAt + 300000),
        };
        return sendLanding(res, swocLanding);
      }
      return send(feed);
    }
    if (path === "/search") {
      if (s.token || req.method !== "GET") return send(await search(p, s));
      p.sort();
      const key = p.toString();
      const hit = guestFeeds.get(key);
      if (hit?.until > Date.now()) return sendLanding(res, hit);
      const feed = await search(p, s);
      if (feed.partial || feed.retryAt || feed.stale || key.length > 1024) return send(feed);
      const page = { body: Buffer.from(JSON.stringify(feed)),
        until: Math.min(Date.now() + 60000, feed.updatedAt + 300000) };
      if (guestFeeds.size >= 24) guestFeeds.delete(guestFeeds.keys().next().value);
      guestFeeds.set(key, page);
      return sendLanding(res, page);
    }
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
    if (e.retryAt) {
      res.setHeader("Retry-After", Math.max(1,Math.ceil((e.retryAt-Date.now())/1000)));
      res.statusCode = e.localStatus || 503;
      return send({error:e.message,retryAt:e.retryAt});
    }
    res.statusCode = e.localStatus || 502;
    send({ error: e.localStatus ? e.message : "Request could not be completed. Try again.", ...(e.localStatus && e.code ? { code: e.code } : {}) });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  http
    .createServer({requestTimeout:30000,headersTimeout:10000,maxHeaderSize:16384},handler)
    .listen(PORT, process.env.HOST || "127.0.0.1", () => console.log(origin));
}
