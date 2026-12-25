import {
  skillMatches,
  contributionPreferences,
  availabilityStatus,
  repositoryInsights,
  personalizedSummary,
} from "/explanations.mjs";
const checks = ["first", "free", "low"];
const choices = ["type", "age", "sort"];
const $ = (s) => document.querySelector(s),
  el = (id) => $("#" + id),
  icon = (name) => `<i data-lucide="${name}"></i>`,
  icons = () => lucide.createIcons();
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const github =
  '<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-1.08-2.7-1.08-.36-.93-.89-1.18-.89-1.18-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.96 0-.87.31-1.59.82-2.15-.08-.2-.35-1.02.08-2.12 0 0 .67-.21 2.2.82a7.7 7.7 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.43 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.08-1.88 3.75-3.66 3.95.29.25.54.74.54 1.49v2.34c0 .21.15.46.55.38A8 8 0 0 0 8 0"/></svg>';
let trees = "";
for (let i = 0; i < 52; i++) {
  const x = 180 + i * 8,
    y = 223 - (x - 180) * 0.14 + 14 * Math.sin(i * 0.24),
    h = (12 + Math.sin(i * 31) * 10) * (x / 180) + (i === 46 ? 36 : 0);
  trees += `<path transform="translate(${x} ${y}) scale(${h / 50})" d="M0-50L-8-30H-5L-12-16H-8L-15 0H15L8-16H12L5-30H8Z" />`;
}
el("scene").innerHTML =
  `<circle fill="#ffdf99" cx="325" cy="87" r="48"/><path fill="#fff" opacity=".76" d="M130 69q4-10 18-8q17-32 40-4q20-2 26 12ZM420 37q6-9 17-6q12-21 29 0q13-2 18 6Z"/>
<path fill="#b3ded0" d="M0 210L145 108L167 118L229 76L330 150L505 78L580 103V210Z"/>
<path fill="#86c6b0" d="M34 210L165 154L194 162L294 98L368 143L483 109L580 69V210Z"/>
<path fill="#51a68b" d="M100 210L251 150L298 159L423 64L580 175V210Z"/>
<path fill="#328c77" d="M423 64L397 118L421 113L373 167L580 200V151L501 125Z"/>
<path fill="#fcf8da" d="M386 92L423 64L463 93L437 83L441 94L419 80L403 91L408 81Z"/>
<path fill="#21775f" d="M100 210Q193 166 264 180T460 155L580 112V210Z"/>
<path d="M423 65V21" stroke="#124a3b" stroke-width="3"/><path fill="#f58645" d="M424 21q11-5 22 0t21-1l-7 9 7 9q-9 5-21 0t-22 0Z"/>
<path d="M126 211Q148 119 251 146T382 98" stroke="#fffbdb" stroke-width="2.5" fill="none" stroke-dasharray="5 6"/><circle cx="251" cy="146" r="6" stroke="white" stroke-width="3" fill="#067558"/>
<g fill="#125946">${trees}<path d="M150 210Q250 185 320 198T580 134V210Z"/></g>
<path d="M215 43q7-2 12 5q4-8 12-7m14-10q6 0 9 5q2-6 9-6m227 38q7-1 10 5q4-7 11-7" fill="none" stroke="#337862" stroke-width="2"/>`;
const colors = {
  JavaScript: "#edc229",
  TypeScript: "#3178c6",
  Python: "#4485bb",
  React: "#16b5da",
  Go: "#00add8",
  Rust: "#c37347",
  Java: "#e27937",
  "Next.js": "#888",
  Vue: "#41b883",
};
el("languages").innerHTML = [
  ...Object.keys(colors),
  "Swift",
  "Ruby",
  "PHP",
  "Kotlin",
  "Dart",
  "CSS",
  "HTML",
  "C++",
  "C#",
  "Flutter",
  "Angular",
  "Node.js",
  "Tailwind",
]
  .map((x) => `<option>${x}</option>`)
  .join("");
let me = {},
  profile = { tech: [], saved: [] },
  current = "discover",
  items = [],
  page = 1,
  request = 0,
  toastTimer,
  sync = Promise.resolve();
const dialog = $("dialog");
function notify(msg) {
  el("toast").textContent = msg;
  el("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el("toast").hidden = true), 4000);
}
const md = window.markdownit({ html: false, linkify: true });
md.renderer.rules.image = (tokens, k) =>
  esc(tokens[k].content || "Image on GitHub");
let dialogVersion = 0;
function popup(html, preview = false) {
  dialogVersion++;
  dialog.classList.toggle("preview", preview);
  dialog.scrollTop = 0;
  el("detail").innerHTML = html;
  dialog.showModal();
  icons();
}
el("close").onclick = () => {
  dialogVersion++;
  dialog.close();
};
async function api(path, data) {
  const r = await fetch(
    "/" + path,
    data ? { method: "POST", body: JSON.stringify(data) } : {},
  );
  const json = await r.json();
  if (!r.ok) {
    const hint = json.retryAt
      ? " Try again after " + new Date(json.retryAt).toLocaleTimeString() + "."
      : "";
    throw Object.assign(Error((json.error || "Request failed") + hint), {
      retryAt: json.retryAt,
    });
  }
  return json;
}
let lastSearch,
  refreshing = false,
  editing = false;
function write(change) {
  const body = structuredClone({ ...change, account: me.user.id });
  const pending = sync.then(() => api("profile", body));
  sync = pending.catch(() => {});
  return pending;
}
function cacheProfile() {
  try {
    localStorage.setItem("mw" + (me.user?.id || ""), JSON.stringify(profile));
  } catch {
    notify("Browser storage unavailable");
  }
}
function searchState() {
  return JSON.stringify([
    profile.tech,
    ...[...checks, ...choices, ...metrics, "q"].map((k) => profile.prefs?.[k]),
  ]);
}
function persist(alreadySaved = false) {
  cacheProfile();
  const state = searchState();
  if (!me.user || state === lastSearch) return;
  lastSearch = state;
  if (!alreadySaved)
    write({ action: "search", tech: profile.tech, prefs: profile.prefs }).catch(
      (e) => {
        if (lastSearch === state) lastSearch = undefined;
        notify("Sync failed: " + e.message);
      },
    );
}
async function refreshAccount() {
  if (!me.user || document.hidden || refreshing || editing || dialog.open)
    return;
  refreshing = true;
  try {
    await sync;
    const before = sync;
    const remote = await api("me");
    if (before !== sync || editing || dialog.open) return;
    if (remote.user?.id !== me.user.id) {
      location.reload();
      return;
    }
    const next = remote.profile;
    if (!next) return;
    const changed =
      JSON.stringify(next.developer) !== JSON.stringify(profile.developer);
    const bookmarks =
      JSON.stringify(next.saved) !== JSON.stringify(profile.saved);
    if (!changed && !bookmarks) return;
    profile.saved = next.saved;
    profile.developer = next.developer;
    el("useProfile").hidden = !profile.developer;
    el("count").textContent = profile.saved.length;
    cacheProfile();
    if (changed && current === "forYou") view("forYou");
    else if (current === "saved" || el("list").querySelector("article"))
      render();
  } catch {
    // Keep the current view during temporary network failures. Retry on focus or next poll.
  } finally {
    refreshing = false;
  }
}
function chips() {
  el("chips").innerHTML = [
    ...new Set([...Object.keys(colors), ...profile.tech]),
  ]
    .map(
      (t) =>
        `<button aria-pressed="${profile.tech.includes(t)}" class="${profile.tech.includes(t) ? "on" : ""}"><b style="background:${Object.hasOwn(colors, t) ? colors[t] : "#799"}"></b>${esc(t)}</button>`,
    )
    .join("");
}
function toggle(t) {
  if (profile.tech.includes(t))
    profile.tech = profile.tech.filter((v) => v !== t);
  else if (profile.tech.length < 5) profile.tech.push(t);
  else return notify("Choose up to five technologies.");
  chips();
  load();
}
el("chips").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) toggle(b.textContent);
};
function technology(value) {
  const t = value
    .trim()
    .replace(/[^\p{L}\p{N} .#+_-]/gu, "")
    .trim();
  return (
    [...el("languages").options].find(
      (o) => o.value.toLowerCase() === t.toLowerCase(),
    )?.value || t
  );
}
el("add").onsubmit = (e) => {
  e.preventDefault();
  const t = technology(el("tech").value);
  if (!t) return notify("Enter a technology");
  el("tech").value = "";
  if (!profile.tech.includes(t)) toggle(t);
};
function params() {
  const p = new URLSearchParams();
  for (const f of checks) if (el(f).checked) p.set(f, "1");
  for (const f of ["age", "type", "sort"]) p.set(f, el(f).value);
  for (const key of metrics) if (el(key).value) p.set(key, el(key).value);
  for (const t of profile.tech) p.append("tech", t);
  p.set("q", el("query").value.trim());
  return p;
}
function ago(d) {
  const m = Math.max(0, (Date.now() - Date.parse(d)) / 60000);
  return m < 1
    ? "Just now"
    : m < 60
      ? Math.floor(m) + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
const linkChecks = new Map();
const issueRef = (i) => i.repo + "#" + i.number;
function pullStatus(ref, detail = false) {
  const prs = prLabel(ref, detail);
  const check = linkChecks.get(ref);
  if (!me.user || !check || check.pending) return prs;
  const claims = check.result?.claims;
  if (!claims)
    return prs + (detail ? "<span>Comment check unavailable</span>" : "");
  if (!claims.length)
    return (
      prs +
      (detail ? "<span>No claim signals found in recent comments.</span>" : "")
    );
  const label = claims[0].active ? "Possible claim" : "Interest expressed";
  if (!detail)
    return (
      prs + `<button class="claim" data-action="preview">${label} →</button>`
    );
  return (
    prs +
    `<section class="claimEvidence"><strong>${label}</strong>
    <span>Based on the latest 20 comments within 30 days. Check the discussion before starting.</span>
    ${claims.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener">@${esc(c.author)} · ${c.active ? "Indicated work" : "Expressed interest"} · ${ago(c.createdAt)} ↗</a>`).join("")}</section>`
  );
}
function prLabel(ref, detail = false) {
  if (!me.user)
    return detail ? "Sign in to check linked PRs and comment activity." : "";
  const check = linkChecks.get(ref);
  if (!check || check.pending) return "Checking PRs and comments…";
  const links = check.result;
  if (links?.count == null)
    return (
      "Linked PRs unavailable" +
      (detail && check.error ? ". " + esc(check.error) : "")
    );
  if (!links.count) return "No open linked PRs";
  const label =
    links.count + " open linked PR" + (links.count === 1 ? "" : "s");
  if (!detail)
    return `<button class="hasPull" data-action="preview">${label} →</button>`;
  return `<strong>${label}</strong>${links.pulls.map((pr) => `<a target="_blank" rel="noopener" href="${esc(pr.url)}">#${pr.number} · ${pr.isDraft ? "Draft · " : ""}${esc(pr.title)}</a>`).join("")}${links.count > links.pulls.length ? "Showing the first five. See GitHub for all links." : ""}`;
}
function checkLinks(data) {
  if (!me.user) return;
  const now = Date.now();
  for (const [ref, c] of linkChecks) if (c.until <= now) linkChecks.delete(ref);
  const refs = [...new Set(data.map(issueRef))].filter(
    (ref) => !linkChecks.has(ref),
  );
  for (let start = 0; start < refs.length; start += 40) {
    const batch = refs.slice(start, start + 40);
    for (const ref of batch)
      linkChecks.set(ref, { pending: true, until: Infinity });
    const finish = (results, error) => {
      batch.forEach((ref, index) => {
        const result = results[index];
        linkChecks.set(ref, {
          result,
          error,
          until: Date.now() + (result ? 120000 : 30000),
        });
      });
      if (lowCompetition() && items.some((i) => batch.includes(issueRef(i))))
        render();
      for (const node of document.querySelectorAll("[data-pull-ref]")) {
        const ref = node.dataset.pullRef;
        if (batch.includes(ref))
          node.innerHTML = pullStatus(
            ref,
            node.classList.contains("pullDetail"),
          );
      }
    };
    api("linked", batch).then(
      (results) => finish(results),
      (e) => finish([], e.message),
    );
  }
}

function lowCompetition() {
  return (
    !!me.user &&
    (current === "discover"
      ? el("low").checked
      : current === "forYou" && profile.developer?.low)
  );
}
function competition(issue) {
  const check = linkChecks.get(issueRef(issue));
  if (issue.assigned > 0) return "busy";
  if (check?.pending) return "pending";
  const links = check?.result;
  if (links?.count > 0 || links?.claims?.length) return "busy";
  if (
    issue.assigned === 0 &&
    links?.count === 0 &&
    Array.isArray(links.claims) &&
    links.claims.length === 0
  )
    return "clear";
  return "unknown";
}
function competitionSummary(data) {
  const counts = { busy: 0, clear: 0, unknown: 0, pending: 0 };
  for (const issue of data) counts[competition(issue)]++;
  const parts = [
    counts.clear + " of " + data.length + " shown",
    counts.busy + " with competition signals",
  ];
  if (counts.pending) parts.push(counts.pending + " pending");
  if (counts.unknown) parts.push(counts.unknown + " unchecked");
  el("competitionStats").textContent = parts.join(" · ");
  el("competition").hidden = false;
  el("retryChecks").hidden = !counts.unknown || !!counts.pending;
  return counts.pending
    ? "Checking pull requests and recent comments…"
    : counts.unknown
      ? "No verified matches yet. Some issues could not be checked."
      : "No low-competition issues on the pages loaded so far.";
}
el("retryChecks").onclick = () => {
  for (const issue of items)
    if (competition(issue) === "unknown") linkChecks.delete(issueRef(issue));
  render();
};

const metricNames = {
  response: "First team reply",
  review: "First PR review",
  merge: "PR merge",
};
const metrics = Object.keys(metricNames);
el("speedFields").innerHTML = metrics
  .map(
    (k) => `<label for="${k}">${metricNames[k]}</label><select id="${k}">
<option value="">Any time</option><option value="6">Within 6 hours</option><option value="24">Within 1 day</option><option value="72">Within 3 days</option><option value="168">Within 7 days</option><option value="720">Within 30 days</option></select>`,
  )
  .join("");
let speedLimit = 5;
const histories = new Map();
function speedFilter(data) {
  const prefs = current === "forYou" ? profile.developer : profile.prefs;
  const keys = metrics.filter((k) => Number(prefs?.[k]) > 0);
  el("speedSummary").hidden = true;
  if (current === "saved" || !keys.length || !data.length) return null;
  const repos = [...new Set(data.map((i) => i.repo))];
  const matches = new Map();
  let unknown = 0,
    failed = 0,
    slow = 0,
    waiting = 0,
    error = "";
  const batch = repos.slice(0, speedLimit);
  const prefix = keys.join(",") + ":";
  for (const repo of batch) {
    const id = prefix + repo;
    let row = histories.get(id);
    if (!row || row.until < Date.now()) {
      if (!waiting) {
        row = { pending: true, until: Infinity };
        histories.set(id, row);
        const finish = (values) => {
          histories.set(id, {
            ...values,
            until: Date.now() + (values.error ? 30000 : 1800000),
          });
          if (current !== "saved" && items.some((i) => i.repo === repo))
            render();
        };
        api(
          "insights?" + new URLSearchParams({ repo, metrics: keys.join(",") }),
        ).then(
          (stats) => finish({ stats }),
          (e) => finish({ error: e.message }),
        );
      }
      waiting++;
      continue;
    }
    if (row.pending) {
      waiting++;
      continue;
    }
    if (row.error) {
      failed++;
      error = row.error;
      continue;
    }
    const stats = row.stats;
    if (keys.some((k) => !(stats[k]?.n >= 3 && Number.isFinite(stats[k].h))))
      unknown++;
    else if (keys.some((k) => stats[k].h > Number(prefs[k]))) slow++;
    else
      matches.set(
        repo,
        keys
          .map(
            (k) => metricNames[k] + " " + Number(stats[k].h.toFixed(1)) + "h",
          )
          .join(" · "),
      );
  }
  el("speedSummary").hidden = false;
  const parts = [
    batch.length - waiting + " of " + repos.length + " repositories checked",
    matches.size + " matched",
  ];
  if (slow) parts.push(slow + " over limit");
  if (unknown) parts.push(unknown + " insufficient data");
  if (failed) parts.push(failed + " unavailable. " + error);
  if (waiting) parts.push("Checking…");
  el("speedStats").textContent = parts.join(" · ");
  el("nextRepos").hidden = !!waiting || batch.length === repos.length;
  el("retryRepos").hidden = !!waiting || !failed;
  return { matches, waiting };
}
el("nextRepos").onclick = () => {
  speedLimit += 5;
  render();
};
el("retryRepos").onclick = () => {
  for (const [id, row] of histories) if (row.error) histories.delete(id);
  render();
};

function render() {
  el("count").textContent = profile.saved.length;
  const data = current === "saved" ? profile.saved : items;
  const speed = speedFilter(data);
  const low = lowCompetition();
  checkLinks(low ? data.filter((i) => i.assigned === 0) : data);
  const empty = low && data.length ? competitionSummary(data) : null;
  el("list").innerHTML =
    data
      .map((i, k) => {
        if (low && competition(i) !== "clear") return "";
        if (speed && !speed.matches.has(i.repo)) return "";
        const marked = profile.saved.some((j) => j.url === i.url);
        const personal = current === "forYou";
        const tags = [
          ...new Set(personal ? i.labels : [...i.matches, ...i.labels]),
        ].slice(0, 5);
        const reason =
          personal && i.matches.length
            ? `<div class="reason">${icon("sparkles")} Matches ${esc(i.matches.join(" · "))}</div>`
            : "";
        const explanationBtn = personal
          ? `<button class="why-btn right" data-action="why" aria-label="Why this issue?" style="padding: 6px 10px; font-size: 12px; background: var(--soft); border: 1px solid var(--line); border-radius: 7px; color: var(--ink);">${icon("information")} Why?</button>`
          : "";
        return `<article data-index="${k}"><div class="repo row"><img alt="" width="22" height="22" src="https://avatars.githubusercontent.com/${esc(i.repo.split("/")[0])}?s=48"><span>${esc(i.repo)} &nbsp; #${i.number}</span><button class="right ${marked ? "marked" : ""}" data-action="save" aria-label="${marked ? "Remove bookmark" : "Save issue"}">${icon("bookmark")}</button></div>
 <button class="title" data-action="preview">${esc(i.title)}</button>${reason}${speed ? `<div class="reason">Medians · ${speed.matches.get(i.repo)}</div>` : ""}${explanationBtn}<div class="tags">${me.user ? `<span class="pullBadge" data-pull-ref="${esc(issueRef(i))}">${pullStatus(issueRef(i))}</span>` : ""}${tags.map((t) => `<span class="tag ${/good first/i.test(t) ? "good" : /bug/i.test(t) ? "bug" : i.matches.includes(t) ? "match" : ""}">${esc(t)}</span>`).join("")}</div>
 <div class="meta"><span>${icon("clock")}${ago(i.date)}</span><span>${icon("message-square")}${i.comments}</span><span>${icon("user-round")}${i.assigned ? "Assigned" : "Unassigned"}</span><button class="link right" data-action="metrics">${icon("activity")}Insights</button><a href="${esc(i.url)}" target="_blank" rel="noopener">GitHub ${icon("arrow-up-right")}</a></div>
 <div class="explanation-section" hidden></div></article>`;
      })
      .join("") ||
    `<div class="message">${speed ? (speed.waiting ? "Checking historical medians…" : "No issues meet all filters in the checked repositories.") : empty || (current === "saved" ? "Bookmark an issue to see it here." : current === "forYou" ? "No open issues match your profile. Try a wider date range or fewer preferences." : "No matches. Try fewer filters or a broader keyword.")}</div>`;
  icons();
}
let limitTimer;
function showSearchLimit(until, next, partial) {
  const banner = el("searchLimit");
  banner.hidden = false;
  el("more").hidden = true;
  if (!items.length) el("list").replaceChildren();
  const text = partial ? "Some skill searches are missing. " : "";
  const retry = el("retrySearch");
  retry.onclick = () => load(next);
  function tick() {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    retry.disabled = seconds > 0;
    el("limitText").textContent =
      text +
      (seconds > 0
        ? "GitHub rate limit reached. Retry in " +
          Math.floor(seconds / 60) +
          ":" +
          String(seconds % 60).padStart(2, "0") +
          "."
        : "You can retry your search now.");
    if (seconds <= 0) clearInterval(limitTimer);
  }
  limitTimer = setInterval(tick, 1000);
  tick();
}
async function load(next = false, alreadySaved = false) {
  const n = ++request;
  if (!next) {
    el("competition").hidden = true;
    el("speedSummary").hidden = true;
    speedLimit = 5;
  }
  clearInterval(limitTimer);
  el("searchLimit").hidden = true;

  el("more").hidden = true;
  if (current === "saved") {
    render();
    return;
  }
  if (current === "forYou" && !profile.developer) {
    items = [];
    el("list").innerHTML =
      '<div class="message">Your recommendations will appear here once you save your profile.</div>';
    return;
  }
  const p = current === "forYou" ? feedParams(profile.developer) : params();
  if (current === "discover") {
    profile.prefs = Object.fromEntries(p);
    persist(alreadySaved);
  }
  if (!next) {
    el("more").disabled = false;
    el("more").textContent = "Load more";
    page = 1;
    items = [];
    el("list").innerHTML =
      '<div class="message">Searching public GitHub issues…</div>';
  } else {
    el("more").hidden = false;
    el("more").disabled = true;
    el("more").textContent = "Loading…";
  }
  // Preserve the separate Discover setting when low competition is switched off.
  if (lowCompetition()) p.set("free", "1");
  p.delete("low");
  p.set("page", next ? page + 1 : 1);
  try {
    const r = await api("search?" + p);
    if (request !== n) return;
    if (next && !r.retryAt) page++;
    const known = new Map(items.map((i) => [i.url, i]));
    const fresh = [];
    for (const issue of r.items) {
      const previous = known.get(issue.url);
      if (previous) {
        previous.matches = [
          ...new Set([...previous.matches, ...issue.matches]),
        ];
      } else {
        known.set(issue.url, issue);
        fresh.push(issue);
      }
    }
    // Stable sorting preserves the user's preferred order for equal matches.
    if (current === "forYou")
      fresh.sort((a, b) => b.matches.length - a.matches.length);
    items.push(...fresh);
    render();
    el("more").hidden = !r.more;
    if (r.retryAt) showSearchLimit(r.retryAt, next, true);
    else if (r.partial) notify("GitHub returned partial results.");
  } catch (e) {
    if (n !== request) return;
    if (e.retryAt) return showSearchLimit(e.retryAt, next, false);
    if (next) {
      notify(e.message);
      el("more").hidden = false;
    } else {
      el("list").innerHTML =
        `<div class="message">${esc(e.message)}<button id="retry" class="link">Retry</button></div>`;
      el("retry").onclick = () => load();
    }
  } finally {
    if (n === request) {
      el("more").disabled = false;
      el("more").textContent = "Load more";
    }
  }
}
function feedParams(d) {
  const p = new URLSearchParams();
  for (const key of checks) if (d[key]) p.set(key, "1");
  for (const key of choices) p.set(key, d[key]);
  for (const skill of d.tech) p.append("tech", skill);
  return p;
}

function showCriteria(d) {
  const filters = d
    ? [
        ...(d.first ? ["Good first issue"] : []),
        ...(d.low
          ? ["Low competition (unassigned)"]
          : d.free
            ? ["Unassigned only"]
            : []),
        ...metrics
          .filter((k) => d[k])
          .map((k) => metricNames[k] + " ≤ " + d[k] + "h"),
        ...choices.map(
          (key) =>
            [...el(key).options].find((o) => o.value === d[key])?.textContent,
        ),
      ]
    : [];
  el("criteria").innerHTML = d
    ? `<div class="tags">${d.tech.map((t) => `<span class="tag match">${esc(t)}</span>`).join("") || "All technologies"}</div>
    <ul>${filters.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
    ${d.tech.length > 1 ? "<p>Each page puts issues matching more skills first. Your sort order breaks ties.</p>" : ""}`
    : "<p>Save your skills and contribution preferences to start receiving recommendations.</p>";
  el("editFeed").textContent = d ? "Edit profile" : "Set up profile";
}
function view(tab, alreadySaved = false) {
  dialogVersion++;
  current = tab;
  for (const id of ["discover", "forYou", "saved", "quickWins"]) {
    el(id).classList.toggle("active", id === tab);
    if (id === tab) el(id).setAttribute("aria-current", "page");
    else el(id).removeAttribute("aria-current");
  }
  for (const x of ["aside", "#hero", "#sort", "#filters"])
    $(x).hidden = tab !== "discover";
  el("feedProfile").hidden = tab !== "forYou";
  if (tab === "forYou") showCriteria(profile.developer);
  $(".layout").style.display = tab === "saved" ? "block" : "";
  $(".layout").style.marginTop = tab !== "discover" ? "30px" : "";
  el("heading").textContent = {
    saved: "Saved issues",
    forYou: "For You",
    discover: "Open issues",
  }[tab];
  load(false, alreadySaved);
}
for (const id of ["discover", "forYou", "saved"])
  el(id).onclick = () => view(id);
el("editFeed").onclick = editProfile;
el("filters").onclick = () => $("aside").classList.toggle("show");
el("search").onsubmit = (e) => {
  e.preventDefault();
  load();
};
for (const id of [...choices, ...checks, ...metrics])
  el(id).onchange = () => load();
el("reset").onclick = () => {
  profile.tech = [];
  for (const s of document.querySelectorAll("select")) s.selectedIndex = 0;
  for (const key of checks) el(key).checked = false;
  el("query").value = "";
  chips();
  load();
};
const showQuickWins = () => {
  if (!me.user) {
    notify("Sign in to check competition signals.");
    return;
  }
  if (current !== "discover") view("discover");
  el("first").checked = true;
  el("free").checked = true;
  if (me.user && el("low")) {
    el("low").checked = true;
  }
  load();
  el("discover").classList.remove("active");
  el("discover").removeAttribute("aria-current");
  el("quickWins").classList.add("active");
  el("quickWins").setAttribute("aria-current", "page");
  el("heading").textContent = "Quick Wins";
  notify(
    "Applied Quick Wins filters: Good first issue, Unassigned, Low competition",
  );
};
el("quickWinsBtn").onclick = showQuickWins;
el("quickWins").onclick = showQuickWins;
el("more").onclick = () => load(true);
el("list").onclick = async (e) => {
  const action = e.target.closest("button")?.dataset.action;
  if (!action) return;
  const i = (current === "saved" ? profile.saved : items)[
    e.target.closest("article").dataset.index
  ];
  if (action === "save") {
    const idx = profile.saved.findIndex((j) => j.url === i.url);
    if (me.user) {
      const button = e.target.closest("button");
      button.disabled = true;
      try {
        const result = await write({
          action: "bookmark",
          url: i.url,
          issue: idx < 0 ? i : null,
        });
        profile.saved = result.saved;
      } catch (error) {
        notify("Sync failed: " + error.message);
        return;
      } finally {
        button.disabled = false;
      }
    } else if (idx < 0) profile.saved.unshift(i);
    else profile.saved.splice(idx, 1);
    cacheProfile();
    el("count").textContent = profile.saved.length;
    if (current === "saved" || el("list").querySelector("article")) render();
    notify(idx < 0 ? "Issue saved" : "Bookmark removed");
    return;
  }
  if (action === "why") {
    const issue = i;
    if (!me.user || !profile.developer) return;

    popup("<h3>Why this issue?</h3><p>Loading explanation…</p>", true);
    const target = el("detail"),
      version = dialogVersion,
      originalProfile = JSON.stringify(profile.developer);
    const ref = issueRef(issue);
    const linkedResult = linkChecks.get(ref)?.result;
    const [linkedResponse, insightsResponse] = await Promise.allSettled([
      linkedResult
        ? Promise.resolve(linkedResult)
        : api("linked", [ref]).then((r) => r[0]),
      api("insights?" + new URLSearchParams({ repo: issue.repo })),
    ]);
    if (
      !dialog.open ||
      version !== dialogVersion ||
      originalProfile !== JSON.stringify(profile.developer)
    )
      return;
    const linked =
      linkedResponse.status === "fulfilled" ? linkedResponse.value : null;
    const claims = Array.isArray(linked?.claims) ? linked.claims : null;
    const repoData =
      insightsResponse.status === "fulfilled" ? insightsResponse.value : null;
    const skillData = skillMatches(issue, profile.developer);
    const contribData = contributionPreferences(issue, {
      ...profile.developer,
      prefs: profile.developer,
    });
    const availability = availabilityStatus(issue, linked, claims);
    const repoInsights = repoData
      ? repositoryInsights(issue.repo, repoData)
      : null;
    const summary = personalizedSummary(
      issue,
      skillData,
      contribData,
      availability,
      repoInsights,
    );
    // Build explanation HTML
    let html = `<div class="explanation-dialog"><h3>Why this issue?</h3>`;

    // Skill matches section
    if (skillData && skillData.count > 0) {
      html += `<div class="explanation-section"><h4>Skill matches</h4>`;
      html += `<p>${skillData.count} of your ${skillData.total} selected skills</p>`;
      skillData.matches.slice(0, 3).forEach((m) => {
        html += `<p class="match-reason">${esc(m.reason)}</p>`;
      });
      html += `</div>`;
    }

    // Contribution preferences section
    if (contribData && contribData.matched.length > 0) {
      html += `<div class="explanation-section"><h4>Contribution preferences</h4>`;
      contribData.matched.forEach((m) => {
        html += `<p>${esc(m.label)}</p>`;
      });
      if (contribData.issues.length > 0) {
        html += `<p class="issue-note">Not matched: ${esc(contribData.issues.join(". "))}.</p>`;
      }
      html += `</div>`;
    }

    if (!linked || linked.count == null)
      html += "<p>Linked pull request data unavailable.</p>";
    if (!claims) html += "<p>Comment activity unavailable.</p>";
    if (!repoData) html += "<p>Repository insights unavailable.</p>";
    // Availability section
    if (availability) {
      html += `<div class="explanation-section"><h4>Availability</h4>`;
      availability.signals.forEach((s) => {
        html += `<p>${esc(s.status)}</p>`;
      });
      html += `</div>`;
    }

    // Repository insights section
    if (repoInsights && repoInsights.sections.length > 0) {
      html += `<div class="explanation-section"><h4>Repository insights</h4>`;
      repoInsights.sections.forEach((s) => {
        html += `<p>${esc(s.label)}: ${esc(s.value)}</p>`;
      });
      html += `</div>`;
    }

    // Personalized summary
    if (summary) {
      html += `<div class="explanation-section"><h4>Summary</h4><p>${esc(summary)}</p></div>`;
    }

    html += `</div>`;

    target.innerHTML = html;
    icons();
    return;
  }

  if (action === "preview") {
    checkLinks([i]);
    popup(
      `<div class="preview-head">${icon("circle-dot")} ${esc(i.repo)} #${i.number}</div>
    <section class="reader" tabindex="0"><h2 id="issueTitle">${esc(i.title).replace(/`([^`]+)`/g, "<code>$1</code>")}</h2>
    <div class="pullDetail" data-pull-ref="${esc(issueRef(i))}">${pullStatus(issueRef(i), true)}</div>
    <div class="markdown">${md.render(i.body || "No description provided.")}</div>
    ${i.body?.length >= 6000 ? "<p>Preview limited to 6,000 characters. Continue on GitHub.</p>" : ""}</section>
    <footer><a class="primary" href="${esc(i.url)}" target="_blank" rel="noopener">Open on GitHub ${icon("arrow-up-right")}</a></footer>`,
      true,
    );
    for (const a of dialog.querySelectorAll(".markdown a")) {
      try {
        const url = new URL(a.getAttribute("href"), i.url);
        if (!["https:", "http:"].includes(url.protocol)) throw Error();
        a.href = url.href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      } catch {
        a.replaceWith(a.textContent);
      }
    }
    return;
  }
  popup(
    `<h2>Repository insights</h2>${esc(i.repo)}<div id="stats"><p>Checking review and merge history…</p></div>`,
  );
  const target = el("stats");
  try {
    const r = await api("insights?repo=" + encodeURIComponent(i.repo));
    function metric(label, m) {
      return `<p>${label} · <b>${m.n < 3 ? "Insufficient data" : m.h < 24 ? Math.round(m.h * 10) / 10 + " hours" : Math.round(m.h / 2.4) / 10 + " days"}</b> (${m.n})</p>`;
    }
    const { total, merged, percent } = r.external;
    const rate = percent === null ? "Insufficient data" : percent + "%";
    const summary = total
      ? merged +
        " of " +
        total +
        " closed PRs from outside contributors merged."
      : "No eligible outside PRs in this sample.";
    target.innerHTML =
      `<section class="acceptance"><strong>External contributor merge rate</strong>
      <div class="rate">${rate}</div>
      ${percent === null ? "" : `<meter min="0" max="100" value="${percent}" aria-label="External contributor merge rate"></meter>`}
      <div>${summary}</div>
      <div class="lowHelp">${percent === null ? "At least 3 outside PRs are needed. " : ""}Based on the ${r.total} most recently updated closed PRs. GitHub author associations identify likely outside contributors. Bots are excluded.</div></section>` +
      metric("Median first team reply", r.response) +
      metric("Median issue closure", r.closure) +
      metric("Median time to merge", r.merge) +
      metric("Median first team review", r.review) +
      `<p>${r.merge.n} of ${r.total} closed pull requests merged overall.</p><p class="repo">Sample from the last 100 updated closed issues and PRs, plus 50 closed PRs. Replies cover ${r.reports} external issue reports. Reviews cover up to ${r.sample} recent external PRs and count formal reviews by owners, members or collaborators. Medians exclude missing events and require three observations. Closure can include unresolved reports.</p>`;
  } catch (e) {
    target.textContent = e.message;
  }
};
function theme(n) {
  document.body.classList.toggle("night", n);
  el("theme").innerHTML = icon(n ? "sun" : "moon");
  icons();
}
theme(localStorage.theme === "dark");
el("theme").onclick = () => {
  const n = !document.body.classList.contains("night");
  localStorage.theme = n ? "dark" : "light";
  theme(n);
};
async function detect() {
  const button = el("detect");
  const label = button.textContent;
  const previous = JSON.stringify(profile.tech);
  button.disabled = true;
  button.textContent = "Checking repositories…";
  try {
    const a = await api("detect");
    if (
      previous !== JSON.stringify(profile.tech) ||
      (dialog.open && el("editor"))
    )
      return;
    if (!a.length)
      return notify("No technologies found in public non-fork repositories.");
    profile.tech = a;
    chips();
    if (current === "discover") load();
    else {
      profile.prefs = Object.fromEntries(params());
      persist();
    }
    notify("Updated tech stack from public repositories.");
  } catch (e) {
    notify(e.message);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
el("detect").onclick = detect;
function applyProfile(defaults, alreadySaved = false) {
  profile.tech = [...defaults.tech];
  for (const key of checks) el(key).checked = defaults[key];
  for (const key of [...choices, ...metrics])
    el(key).value = defaults[key] ?? "";
  chips();
  if (current === "forYou") {
    profile.prefs = Object.fromEntries(params());
    persist(alreadySaved);
    view("forYou");
  } else view("discover", alreadySaved);
}
el("useProfile").onclick = () => applyProfile(profile.developer);

async function editProfile() {
  const previous = profile.developer ?? null;
  const initial = profile.developer || {
    tech: profile.tech,
    ...Object.fromEntries(checks.map((k) => [k, el(k).checked])),
    ...Object.fromEntries(
      [...choices, ...metrics].map((k) => [k, el(k).value]),
    ),
  };
  let skills = [...initial.tech];
  popup(`<section id="editor">
    <h2>Developer profile</h2>
    <div class="row identity">${github} @${esc(me.user.login)}</div>
    <div class="group">
      <div class="row"><strong>Skills</strong><small class="right" id="skillCount"></small></div>
      <div id="skills" class="skillSet"></div>
      <form id="addSkill"><input id="skill" aria-label="Add skill" placeholder="Add a language or framework" list="languages" maxlength="30"><button class="link">Add skill</button></form>
      <div id="skillMessage" role="status"></div>
      <div class="row source">${icon("git-branch")} Detected on GitHub</div>
      <div id="suggestions" class="skillSet" aria-live="polite">Checking public repositories…</div>
    </div>
    <div class="group"><strong>Contribution preferences</strong>
      <div class="profileChecks">${checks.map((k) => `<label><input type="checkbox" id="edit-${k}">${esc(el(k).parentElement.textContent.trim())}</label>`).join("")}</div>
      <div class="lowHelp">Low competition requires unassigned issues with no open linked PRs, recent claims or requests to contribute.</div>
      <div class="profileFields">${choices.map((k, i) => `<div><label for="edit-${k}">${["Issue type", "Date posted", "Sort by"][i]}</label><select id="edit-${k}">${el(k).innerHTML}</select></div>`).join("")}</div>
    </div>
    <div class="group"><strong>Maintainer responsiveness</strong><div class="lowHelp">Median times with at least 3 observations each.</div>
    <div class="profileFields">${metrics.map((k) => `<div><label for="edit-${k}">${metricNames[k]}</label><select id="edit-${k}">${el(k).innerHTML}</select></div>`).join("")}</div></div>
    <p class="hint">Saving updates Discover. Select <strong>Use profile</strong> in Filters to restore your preferences anytime.</p>
    <div role="alert" id="saveError"></div>
    <div class="row group actions"><button class="link" id="out">Sign out</button><button class="right" id="cancelEdit">Cancel</button><button class="primary" id="saveEdit">Save profile</button></div>
  </section>`);
  const editor = el("editor");
  for (const k of checks) el("edit-" + k).checked = initial[k];
  for (const k of [...choices, ...metrics])
    el("edit-" + k).value = initial[k] ?? "";
  let detected;
  const has = (name) =>
    skills.some((s) => s.toLowerCase() === name.toLowerCase());
  function renderSkills() {
    el("skillCount").textContent = skills.length + " of 5";
    el("skills").innerHTML =
      skills
        .map(
          (s) =>
            `<button aria-label="Remove ${esc(s)}">${esc(s)} ${icon("x")}</button>`,
        )
        .join("") || "All technologies";
    if (detected)
      el("suggestions").innerHTML =
        detected
          .map(
            (s) =>
              `<button aria-pressed="${has(s)}">${icon(has(s) ? "check" : "plus")}${esc(s)}</button>`,
          )
          .join("") || "No technologies detected.";
    icons();
  }
  function change(name, remove) {
    const message = el("skillMessage");
    message.textContent = "";
    if (remove)
      skills = skills.filter((s) => s.toLowerCase() !== name.toLowerCase());
    else if (!name) return (message.textContent = "Enter a skill.");
    else if (has(name)) return (message.textContent = "Already selected.");
    else if (skills.length >= 5)
      return (message.textContent = "Remove a skill before adding another.");
    else skills.push(name);
    renderSkills();
    return true;
  }
  el("skills").onclick = (e) => {
    const button = e.target.closest("button");
    if (button) {
      change(button.textContent.trim(), true);
      el("skill").focus();
    }
  };
  el("suggestions").onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const name = button.textContent;
    const index = [...button.parentNode.children].indexOf(button);
    change(name, has(name));
    el("suggestions").children[index].focus();
  };
  el("addSkill").onsubmit = (e) => {
    e.preventDefault();
    if (change(technology(el("skill").value)) === true) el("skill").value = "";
  };
  el("cancelEdit").onclick = () => dialog.close();
  el("out").onclick = async () => {
    await sync;
    await api("logout", {});
    location.assign("/");
  };
  el("saveEdit").onclick = async () => {
    if (
      el("skill").value.trim() &&
      change(technology(el("skill").value)) !== true
    ) {
      el("skill").focus();
      return;
    }
    el("skill").value = "";
    const defaults = { tech: skills };
    for (const k of checks) defaults[k] = el("edit-" + k).checked;
    for (const k of choices) defaults[k] = el("edit-" + k).value;
    const prefs = { q: el("query").value.trim() };
    for (const k of checks) if (defaults[k]) prefs[k] = "1";
    for (const k of choices) prefs[k] = defaults[k];
    for (const k of metrics)
      if (el("edit-" + k).value) prefs[k] = defaults[k] = el("edit-" + k).value;
    editor.inert = true;
    el("close").disabled = true;
    dialog.oncancel = (e) => e.preventDefault();
    try {
      editing = true;
      const result = await write({
        action: "developer",
        previous,
        developer: defaults,
        tech: skills,
        prefs,
      });
      profile.saved = result.saved;
      profile.developer = defaults;
      el("useProfile").hidden = false;
      dialog.close();
      applyProfile(defaults, true);
      notify("Profile saved.");
    } catch (e) {
      el("saveError").textContent = "Could not save profile. " + e.message;
    } finally {
      editing = false;
      editor.inert = false;
      el("close").disabled = false;
      dialog.oncancel = null;
    }
  };
  renderSkills();
  try {
    detected = await api("detect");
    if (editor.isConnected) renderSkills();
  } catch (e) {
    if (editor.isConnected)
      el("suggestions").textContent = e.retryAt
        ? e.message
        : "Suggestions unavailable. Add skills manually.";
  }
}

async function init() {
  try {
    me = await api("me");
  } catch (e) {
    notify(e.message);
  }
  el("login").innerHTML = github + esc(me.user?.login || "Sign in with GitHub");
  el("login").onclick = () => {
    if (me.user) {
      editProfile();
    } else if (me.enabled) location.assign("/login");
    else
      popup(
        "<h2>GitHub sign-in needs setup</h2><p>This local server needs GitHub OAuth credentials. See README.md for setup instructions. You can search and save issues on this device without signing in.</p>",
      );
  };
  const loginRetry = Number(
    new URLSearchParams(location.search).get("loginRetry"),
  );
  if (loginRetry > Date.now()) {
    notify(
      "GitHub limited sign-in. Try again after " +
        new Date(loginRetry).toLocaleTimeString() +
        ".",
    );
    history.replaceState(null, "", "/");
  }
  if (location.search === "?failed") {
    notify("GitHub sign-in failed or was cancelled.");
    history.replaceState(null, "", "/");
  }
  el("forYou").hidden = !me.user;
  el("lowOption").hidden = !me.user;
  el("detect").hidden = !me.user;
  profile =
    me.profile ||
    JSON.parse(localStorage.getItem("mw" + (me.user?.id || "")) || "null") ||
    profile;
  el("useProfile").hidden = !me.user || !profile.developer;
  if (me.user) {
    el("login").title = "Edit developer profile";
    el("login").setAttribute("aria-haspopup", "dialog");
    el("login").insertAdjacentHTML("beforeend", icon("chevron-down"));
  }
  if (me.user) {
    if (me.profile?.prefs) lastSearch = searchState();
    window.addEventListener("focus", refreshAccount);
    document.addEventListener("visibilitychange", refreshAccount);
    setInterval(refreshAccount, 15000);
  }
  const p = profile.prefs;
  if (p) {
    for (const f of checks) el(f).checked = !!p[f];
    for (const f of [...choices, ...metrics]) el(f).value = p[f] ?? "";
    el("query").value = p.q;
  }
  el("count").textContent = profile.saved.length;
  chips();
  icons();
  if (me.user && !p) {
    await detect();
    if (request) return;
  }
  load();
}
init();
