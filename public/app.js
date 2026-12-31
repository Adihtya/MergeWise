import {normalizeActivity,updateActivity,contributionStates} from "/activity.mjs";
import { request as apiRequest, finishLogin, startLogin, clearSession } from "/network.mjs";
import {
  rankPersonalIssues,
  skillMatches,
  contributionPreferences,
  availabilityStatus,
  repositoryInsights,
  personalizedSummary,
} from "/explanations.mjs";
const highlightText = async (...args) => (await import("/highlight.js")).highlightText(...args);
import {
  MAX_SAVED_SEARCHES,
  findSearchByName,
  normalizeSavedSearches,
  normalizeSearchSettings,
  searchSettingsKey,
  validateSearchName,
} from "/searches.mjs";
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
  profile = { tech: [], saved: [], searches: [], searchesRevision: 0 },
  current = "discover",
  items = [],
  page = 1,
  request = 0,
  toastTimer,
  sync = Promise.resolve(),
  searchBusy = null,
  searchEdit = null,
  searchError = "",
  searchStatus = "",
  searchListLoading = false,
  searchDataIssues = [],
  activeSearchId = null,
  activeSearchNotes = [];
const dialog = $("dialog");
const headerRow = $("header > .row");
const primaryNav = headerRow.querySelector("nav");
const headerActions = headerRow.querySelector(".header-actions");
const compactHeader = matchMedia("(max-width: 760px)");
function syncHeaderOrder() {
  if (compactHeader.matches) {
    if (headerActions.nextElementSibling !== primaryNav)
      headerRow.insertBefore(headerActions, primaryNav);
  } else if (primaryNav.nextElementSibling !== headerActions)
    headerRow.insertBefore(primaryNav, headerActions);
}
syncHeaderOrder();
compactHeader.addEventListener("change", syncHeaderOrder);
function notify(msg) {
  el("toast").textContent = msg;
  el("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el("toast").hidden = true), 4000);
}
const codeLanguages = [
  ["JavaScript", "js", ["javascript", "js", "jsx", "mjs", "cjs"]],
  ["TypeScript", "ts", ["typescript", "ts", "tsx"]],
  ["Python", "py", ["python", "py", "python3"]],
  ["Bash", "bash", ["bash", "sh", "shell", "zsh"]],
  ["JSON", "json", ["json", "jsonc"]],
  ["CSS", "css", ["css"]],
  ["HTML", "html", ["html", "htm"]],
  ["XML", "xml", ["xml", "svg"]],
  ["Go", "go", ["go", "golang"]],
  ["Rust", "rs", ["rust", "rs"]],
  ["Java", "java", ["java"]],
  ["C", "c", ["c", "h"]],
  ["C++", "c", ["cpp", "c++", "cc", "cxx", "hpp", "hh"]],
  ["SQL", "sql", ["sql"]],
  ["YAML", "yaml", ["yaml", "yml"]],
  ["TOML", "toml", ["toml"]],
  ["Markdown", "md", ["markdown", "md"]],
  ["Diff", "diff", ["diff", "patch"]],
  ["Dockerfile", "docker", ["docker", "dockerfile"]],
  ["Makefile", "make", ["make", "makefile"]],
  ["Lua", "lua", ["lua"]],
  ["Perl", "pl", ["perl", "pl"]],
  ["HTTP", "http", ["http"]],
  ["INI", "ini", ["ini"]],
  ["CSV", "csv", ["csv"]],
  ["Git", "git", ["git"]],
  ["Log", "log", ["log"]],
  ["Regular expression", "regex", ["regex", "regexp"]],
  ["Assembly", "asm", ["asm", "assembly"]],
];
const codeLanguageAliases = new Map();
for (const [label, id, aliases] of codeLanguages)
  for (const alias of aliases) codeLanguageAliases.set(alias, { id, label });
function resolveCodeLanguage(raw) {
  return codeLanguageAliases.get(String(raw || "").trim().toLowerCase()) || null;
}
function renderCodeBlock(source, info) {
  const raw = String(info || "").trim().split(/\s+/)[0] || "";
  const language = resolveCodeLanguage(raw);
  const shortened = Array.from(raw).slice(0, 40).join("") + (raw.length > 40 ? "…" : "");
  const label = language
    ? language.label
    : raw
      ? `Plain text (${shortened})`
      : "Plain text";
  const id = language?.id || "plain";
  return `<div class="code-block" data-language="${esc(id)}">
    <div class="code-block-head">
      <span class="code-language">${esc(label)}</span>
      <span class="copy-status" role="status" aria-live="polite"></span>
      <button type="button" class="copy-code" data-action="copy-code" aria-label="Copy ${esc(label)} code">${icon("copy")}<span class="copy-label">Copy</span></button>
    </div>
    <pre tabindex="0" aria-label="${esc(label)} code block"><code${language ? ` class="language-${esc(id)}"` : ""}>${esc(source)}</code></pre>
  </div>`;
}
let markdownReady;
function loadMarkdown() {
  return markdownReady ??= import("/markdown.js").then(() => {
    const md = window.markdownit({ html: false, linkify: true });
    md.renderer.rules.image = (tokens, k) =>
      esc(tokens[k].content || "Image on GitHub");
    md.renderer.rules.fence = (tokens, k) =>
      renderCodeBlock(tokens[k].content, tokens[k].info);
    md.renderer.rules.code_block = (tokens, k) =>
      renderCodeBlock(tokens[k].content, "");
    md.renderer.rules.table_open = () =>
      '<table tabindex="0" aria-label="Issue description table">\n';
    return md;
  }).catch(error => {
    markdownReady = undefined;
    throw error;
  });
}
let dialogVersion = 0,
  previewIssue = null,
  dialogIssue = null;
const insightCache = new Map();
const codeSources = new WeakMap();
const copyTimers = new WeakMap();
function popup(html, preview = false) {
  dialogVersion++;
  previewIssue = null;
  dialogIssue = null;
  dialog.classList.toggle("preview", preview);
  dialog.scrollTop = 0;
  el("detail").innerHTML = html;
  const heading = dialog.querySelector("h1, h2, h3");
  if (heading) {
    if (!heading.id) heading.id = "dialogTitle";
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.removeAttribute("aria-label");
  } else {
    dialog.removeAttribute("aria-labelledby");
    dialog.setAttribute("aria-label", "Dialog");
  }
  if (!dialog.open) dialog.showModal();
  else el("close").focus();
  icons();
}
el("close").onclick = () => {
  dialogVersion++;
  dialog.close();
};
dialog.addEventListener("cancel", () => { dialogVersion++; });
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  previewIssue = null;
  dialogIssue = null;
});
el("detail").addEventListener("click", (e) => {
  const copy = e.target.closest('button[data-action="copy-code"]');
  if (copy) {
    e.preventDefault();
    copyCodeBlock(copy);
    return;
  }
  const button = e.target.closest('button[data-action="metrics"]');
  if (button && previewIssue) {
    e.preventDefault();
    openInsights(previewIssue);
  }
});
function legacyCopyText(text) {
  const active = document.activeElement;
  const area = document.createElement("textarea");
  area.value = text;
  area.readOnly = true;
  area.tabIndex = -1;
  area.setAttribute("aria-hidden", "true");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "-9999px";
  area.style.opacity = "0";
  (dialog.open ? dialog : document.body).append(area);
  let ok = false;
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    area.remove();
    if (active instanceof HTMLElement && active.isConnected)
      active.focus({ preventScroll: true });
  }
  if (!ok) throw Error("Clipboard copy failed.");
}
async function copyCodeBlock(button) {
  const block = button.closest(".code-block");
  const code = block?.querySelector("code");
  if (!block || !code) return;
  const source = codeSources.get(block) ?? code.textContent ?? "";
  const label = block.querySelector(".code-language")?.textContent || "Code";
  const status = block.querySelector(".copy-status");
  const visible = button.querySelector(".copy-label");
  const previous = copyTimers.get(block);
  if (previous) clearTimeout(previous);
  let ok = false;
  try {
    if (
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    )
      throw Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(source);
    ok = true;
  } catch {
    try {
      legacyCopyText(source);
      ok = true;
    } catch {
      ok = false;
    }
  }
  visible.textContent = ok ? "Copied" : "Copy failed";
  button.dataset.state = ok ? "success" : "error";
  button.setAttribute(
    "aria-label",
    ok ? `Copied ${label} code` : `Copy failed for ${label} code`,
  );
  status.textContent = ok
    ? `${label} code copied to clipboard.`
    : "Could not copy code. Select the code block and copy it manually.";
  status.dataset.state = ok ? "success" : "error";
  copyTimers.set(
    block,
    setTimeout(() => {
      if (!button.isConnected) return;
      visible.textContent = "Copy";
      button.setAttribute("aria-label", `Copy ${label} code`);
      delete button.dataset.state;
      status.textContent = "";
      delete status.dataset.state;
      copyTimers.delete(block);
    }, ok ? 2000 : 5000),
  );
}
async function enhanceCodeBlocks() {
  await Promise.all(
    [...dialog.querySelectorAll(".code-block")].map(async (block) => {
      const code = block.querySelector("code");
      if (!code) return;
      const source = code.textContent ?? "";
      codeSources.set(block, source);
      const id = block.dataset.language;
      if (!id || id === "plain") {
        block.dataset.highlighted = "false";
        return;
      }
      try {
        const html = await highlightText(source, id, false);
        if (
          !block.isConnected ||
          !dialog.open ||
          codeSources.get(block) !== source
        )
          return;
        code.innerHTML = html;
        block.dataset.highlighted = "true";
      } catch {
        if (!block.isConnected) return;
        code.textContent = source;
        block.dataset.highlighted = "false";
      }
    }),
  );
}
async function api(path, data, signal) {
  const r = await apiRequest(path, data, signal);
  const json = await r.json();
  if (!r.ok) {
    const hint = json.retryAt
      ? " Try again after " + new Date(json.retryAt).toLocaleTimeString() + "."
      : "";
    throw Object.assign(Error((json.error || "Request failed") + hint), {
      retryAt: json.retryAt,
      status: r.status,
      code: json.code,
    });
  }
  return json;
}
let swocCatalog;
let filterTimer;
let feedAbort;
function scheduleFeedLoad() { clearTimeout(filterTimer); filterTimer = setTimeout(() => load(), 180); }
let discoverBeforeSwoc;
let swocSettings;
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
    return true;
  } catch {
    notify("Browser storage unavailable");
    return false;
  }
}
function normalizeStoredProfile(raw, issues = []) {
  const out = { tech: [], saved: [], searches: [], searchesRevision: 0 };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    if (raw !== null && raw !== undefined)
      issues.push("Saved browser data was damaged and was ignored.");
    return out;
  }
  out.activity=normalizeActivity(raw.activity);
  if (Array.isArray(raw.tech))
    out.tech = raw.tech.filter((item) => typeof item === "string").slice(0, 5);
  else if (raw.tech !== undefined)
    issues.push("Saved technologies were unreadable and were cleared.");
  if (Array.isArray(raw.saved))
    out.saved = raw.saved.filter(
      (item) =>
        item && typeof item === "object" && typeof item.url === "string" && /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(item.url) && !item.url.includes(".."),
    );
  else if (raw.saved !== undefined)
    issues.push("Saved bookmarks were unreadable and were ignored.");
  if (raw.prefs && typeof raw.prefs === "object" && !Array.isArray(raw.prefs))
    out.prefs = raw.prefs;
  if (raw.developer && typeof raw.developer === "object" && !Array.isArray(raw.developer))
    out.developer = {
      ...raw.developer,
      tech: Array.isArray(raw.developer.tech)
        ? raw.developer.tech.filter((item) => typeof item === "string")
        : [],
    };
  const normalizedSearches = normalizeSavedSearches(raw.searches);
  out.searches = normalizedSearches.searches;
  issues.push(...normalizedSearches.issues);
  out.searchesRevision =
    Number.isInteger(raw.searchesRevision) && raw.searchesRevision >= 0
      ? raw.searchesRevision
      : 0;
  return out;
}
function loadCachedProfile(id, issues) {
  let text;
  try {
    text = localStorage.getItem("mw" + (id || ""));
  } catch {
    issues.push("Browser storage is unavailable. Saved searches will last only for this tab.");
    return null;
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    issues.push("Saved browser data could not be read and was reset.");
    return null;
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
    const nextSaved = Array.isArray(next.saved) ? next.saved : [];
    const bookmarks =
      JSON.stringify(nextSaved) !== JSON.stringify(profile.saved);
    const searchLocked = searchBusy || searchEdit || searchListLoading;
    const normalizedNext = searchLocked
      ? null
      : normalizeSavedSearches(next.searches);
    const nextRevision = searchLocked
      ? profile.searchesRevision
      : Number.isInteger(next.searchesRevision) && next.searchesRevision >= 0
        ? next.searchesRevision
        : 0;
    const searches =
      !searchLocked &&
      (nextRevision !== profile.searchesRevision ||
        searchSignature(profile.searches) !==
          searchSignature(normalizedNext.searches));
    const activityChanged=JSON.stringify(normalizeActivity(next.activity))!==JSON.stringify(normalizeActivity(profile.activity));
    if (!changed && !bookmarks && !searches && !activityChanged) return;
    profile.activity=normalizeActivity(next.activity);
    if (searches) applyRemoteSearches(next, true);
    profile.saved = nextSaved;
    profile.developer = next.developer;
    el("useProfile").hidden = !profile.developer;
    el("count").textContent = profile.saved.length;
    cacheProfile();
    if (changed && current === "forYou") view("forYou");
    else if (current === "saved" || (current !== "searches" && el("list").querySelector("article")))
      render();
  } catch {
    // Keep the current view during temporary network failures. Retry on focus or next poll.
  } finally {
    refreshing = false;
  }
}
function searchSignature(searches) {
  return JSON.stringify(
    (Array.isArray(searches) ? searches : []).map((item) => ({
      id: item.id,
      name: item.name,
      settings: item.settings,
    })),
  );
}
function applyRemoteSearches(profileData, announce = false) {
  const normalized = normalizeSavedSearches(profileData.searches);
  const revision =
    Number.isInteger(profileData.searchesRevision) &&
    profileData.searchesRevision >= 0
      ? profileData.searchesRevision
      : 0;
  profile.searches = normalized.searches;
  profile.searchesRevision = revision;
  searchDataIssues = normalized.issues;
  if (searchEdit && !profile.searches.some((item) => item.id === searchEdit.id))
    searchEdit = null;
  if (
    activeSearchId &&
    !profile.searches.some((item) => item.id === activeSearchId)
  ) {
    activeSearchId = null;
    activeSearchNotes = [];
    if (announce)
      notify("The active saved search was removed in another session.");
  }
  el("searchCount").textContent = profile.searches.length;
  renderSearchesView();
  renderActiveSearch();
  return true;
}
function currentDiscoverSettings() {
  const lowElement = el("low");
  return {
    q: el("query").value.trim(),
    tech: [...profile.tech],
    first: el("first").checked,
    free: el("free").checked,
    low: !!lowElement?.checked && !!me.user,
    type: el("type").value,
    age: el("age").value,
    sort: el("sort").value,
    response: el("response")?.value || "",
    review: el("review")?.value || "",
    merge: el("merge")?.value || "",
  };
}
function optionText(key, value) {
  const select = el(key);
  if (!select) return String(value ?? "");
  return (
    [...select.options].find(
      (option) => option.value === String(value ?? ""),
    )?.textContent?.trim() ||
    String(value ?? "")
  );
}
function searchSettingsSummary(settings) {
  const normalized = normalizeSearchSettings(settings).settings;
  const parts = [
    normalized.q ? `Keyword “${normalized.q}”` : "Any keyword",
    normalized.tech.length
      ? `Tech: ${normalized.tech.join(", ")}`
      : "All technologies",
  ];
  if (normalized.first) parts.push("Good first issue");
  if (normalized.free) parts.push("Unassigned only");
  if (normalized.low) parts.push("Low competition");
  parts.push(`Issue type: ${optionText("type", normalized.type)}`);
  parts.push(`Date posted: ${optionText("age", normalized.age)}`);
  parts.push(`Sort: ${optionText("sort", normalized.sort)}`);
  for (const key of metrics) {
    if (!normalized[key]) continue;
    parts.push(
      `${metricNames[key]}: ${optionText(key, normalized[key])}`,
    );
  }
  return parts;
}
function renderCurrentSearchSummary() {
  const host = el("currentSearchSummary");
  if (!host) return;
  const parts = searchSettingsSummary(currentDiscoverSettings());
  host.innerHTML = `<span class="summary-label">Current search settings:</span> ${esc(parts.join(" · "))}`;
}
function renderSearchDataNotice() {
  const host = el("searchDataNotice");
  if (!host) return;
  const notes = [
    ...new Set([
      ...searchDataIssues,
      ...profile.searches.flatMap((item) => item.notes || []),
    ]),
  ];
  host.hidden = !notes.length;
  host.textContent = notes.length
    ? "Some saved search data was adjusted: " + notes.join(" ")
    : "";
}
function renderSearchMessages() {
  const error = el("saveSearchError");
  const status = el("savedSearchStatus");
  if (error) error.textContent = searchError || "";
  if (status) status.textContent = searchStatus || "";
}
function renderSavedSearchesList() {
  const host = el("savedSearchesList");
  if (!host) return;
  if (searchListLoading) {
    host.innerHTML = '<div class="message">Refreshing saved searches…</div>';
    return;
  }
  if (!profile.searches.length) {
    host.innerHTML = `<div class="message">${
      me.user
        ? "No saved searches on your account yet. Set filters in Discover, then save the current search here."
        : "No saved searches in this browser yet. Set filters in Discover, then save the current search here."
    }</div>`;
    return;
  }
  const busy = !!searchBusy;
  host.innerHTML = profile.searches
    .map((item) => {
      const safeName = esc(item.name);
      const isActive = activeSearchId === item.id;
      const editing = searchEdit?.id === item.id ? searchEdit : null;
      const disabled = busy ? " disabled" : "";
      const actions = `<div class="saved-search-actions">
        <button type="button" class="primary" data-search-action="run" aria-label="Run saved search ${safeName}"${disabled}>${icon("play")}Run</button>
        <button type="button" data-search-action="rename" aria-label="Rename saved search ${safeName}"${disabled}>${icon("pencil")}Rename</button>
        <button type="button" class="danger-link" data-search-action="delete" aria-label="Delete saved search ${safeName}"${disabled}>${icon("trash-2")}Delete</button>
      </div>`;
      let editForm = "";
      if (editing?.type === "rename") {
        const renameBusy = searchBusy === "rename";
        editForm = `<form class="rename-search" data-search-id="${esc(item.id)}">
          <label class="visually-hidden" for="renameSearchInput">New name for saved search ${safeName}</label>
          <input id="renameSearchInput" maxlength="60" autocomplete="off" value="${esc(editing.value ?? item.name)}" ${busy ? "disabled" : ""} />
          <button type="submit" class="primary"${disabled}>${renameBusy ? "Saving…" : "Save name"}</button>
          <button type="button" data-search-action="cancel-edit"${disabled}>Cancel</button>
        </form>`;
      } else if (editing?.type === "delete") {
        const deleteBusy = searchBusy === "delete";
        editForm = `<div class="delete-confirm" role="group" aria-label="Confirm deleting saved search ${safeName}">
          <p>Delete “${safeName}” from ${me.user ? "your account" : "this browser"}? This cannot be undone.</p>
          <button type="button" class="danger" data-search-action="confirm-delete"${disabled}>${deleteBusy ? "Deleting…" : "Delete search"}</button>
          <button type="button" data-search-action="cancel-edit"${disabled}>Cancel</button>
        </div>`;
      }
      return `<article class="saved-search${isActive ? " active-search-item" : ""}" data-search-id="${esc(item.id)}">
        <div class="saved-search-head">
          <div class="saved-search-title">
            <h3>${safeName}</h3>
            <div class="saved-search-meta">
              <span class="search-scope">${me.user ? "Synced to your account" : "Stored in this browser"}</span>
              ${isActive ? '<span class="tag match">Active</span>' : ""}
            </div>
          </div>
          ${actions}
        </div>
        <p class="search-summary">${esc(searchSettingsSummary(item.settings).join(" · "))}</p>
        ${editForm}
      </article>`;
    })
    .join("");
  icons();
}
function renderSearchesView() {
  const viewHost = el("searchesView");
  if (!viewHost) return;
  el("searchCount").textContent = profile.searches.length;
  el("searchesStorage").textContent = me.user
    ? `Signed in as @${me.user.login}. Saved searches are stored in your MergeWise account and synchronize across sessions using this server. Guest searches in this browser are kept separate and are not merged automatically.`
    : "You are browsing as a guest. Saved searches are stored only in this browser. Sign in to store them in your MergeWise account; guest searches are not merged into an account automatically.";
  el("saveSearchName").disabled = !!searchBusy || searchListLoading;
  el("saveSearchButton").disabled = !!searchBusy || searchListLoading;
  el("saveSearchButton").textContent =
    searchBusy === "create" ? "Saving…" : "Save current search";
  renderCurrentSearchSummary();
  renderSearchDataNotice();
  renderSearchMessages();
  renderSavedSearchesList();
}
function focusSearchAction(id, action) {
  if (!id) return false;
  const node = [...document.querySelectorAll("[data-search-id]")]
    .find((item) => item.dataset.searchId === id)
    ?.querySelector(`[data-search-action="${action}"]`);
  if (node instanceof HTMLElement) {
    node.focus();
    return true;
  }
  return false;
}
function applySearchMutationResult(result) {
  if (Array.isArray(result?.searches)) {
    const normalized = normalizeSavedSearches(result.searches);
    profile.searches = normalized.searches;
    searchDataIssues = normalized.issues;
  }
  if (Number.isInteger(result?.searchesRevision))
    profile.searchesRevision = result.searchesRevision;
  if (Array.isArray(result?.saved)) profile.saved = result.saved;
  if (
    activeSearchId &&
    !profile.searches.some((item) => item.id === activeSearchId)
  ) {
    activeSearchId = null;
    activeSearchNotes = [];
  }
  el("searchCount").textContent = profile.searches.length;
  cacheProfile();
  renderActiveSearch();
}
async function reloadAccountSearches() {
  if (!me.user) return;
  searchListLoading = true;
  renderSearchesView();
  try {
    const remote = await api("me");
    if (remote.user?.id !== me.user.id) {
      location.reload();
      return;
    }
    if (remote.profile) {
      applyRemoteSearches(remote.profile, false);
      cacheProfile();
    }
  } catch (e) {
    searchError =
      (searchError ? searchError + " " : "") +
      "Could not refresh the latest saved searches: " +
      e.message;
  } finally {
    searchListLoading = false;
    renderSearchesView();
  }
}
function clearSearchFeedback() {
  searchError = "";
  searchStatus = "";
}
async function createSavedSearch() {
  clearSearchFeedback();
  const validatedName = validateSearchName(el("saveSearchName").value);
  if (!validatedName.ok) {
    searchError = validatedName.error;
    renderSearchesView();
    el("saveSearchName").focus();
    return;
  }
  if (findSearchByName(profile.searches, validatedName.name)) {
    searchError = "A saved search with that name already exists.";
    renderSearchesView();
    el("saveSearchName").focus();
    return;
  }
  if (profile.searches.length >= MAX_SAVED_SEARCHES) {
    searchError = `You can save up to ${MAX_SAVED_SEARCHES} searches. Delete one before saving another.`;
    renderSearchesView();
    return;
  }
  const settings = normalizeSearchSettings(currentDiscoverSettings()).settings;
  searchBusy = "create";
  renderSearchesView();
  let focusId = null;
  let saved = false;
  let storageFailed = false;
  try {
    if (me.user) {
      const result = await write({
        action: "search-create",
        name: validatedName.name,
        settings,
        revision: profile.searchesRevision,
      });
      applySearchMutationResult(result);
      focusId = profile.searches.find(
        (item) => item.name === validatedName.name,
      )?.id;
    } else {
      const now = new Date().toISOString();
      const record = {
        id:
          (globalThis.crypto?.randomUUID?.() ||
            Date.now().toString(36) +
              Math.random().toString(36).slice(2)).replace(
            /[^A-Za-z0-9_-]/g,
            "",
          ).slice(0, 64) || "search-" + Date.now(),
        name: validatedName.name,
        settings,
        createdAt: now,
        updatedAt: now,
      };
      profile.searches.unshift(record);
      profile.searchesRevision = (profile.searchesRevision || 0) + 1;
      focusId = record.id;
      storageFailed = !cacheProfile();
      el("searchCount").textContent = profile.searches.length;
    }
    saved = true;
    activeSearchId = focusId;
    activeSearchNotes = [];
    el("saveSearchName").value = "";
    searchStatus = me.user
      ? `Saved “${validatedName.name}” to your account.`
      : storageFailed
        ? `Saved “${validatedName.name}” for this tab only because browser storage is unavailable.`
        : `Saved “${validatedName.name}” in this browser.`;
    renderActiveSearch();
  } catch (e) {
    searchError = "Could not save search. " + e.message;
    if (e.code === "stale-searches") {
      searchError += " Latest saved searches loaded; review them and save again.";
      await reloadAccountSearches();
    }
  } finally {
    searchBusy = null;
    renderSearchesView();
    if (saved && focusId) focusSearchAction(focusId, "run");
    else if (searchError) el("saveSearchName").focus();
  }
}
function startRenameSearch(id) {
  const item = profile.searches.find((search) => search.id === id);
  if (!item) return;
  clearSearchFeedback();
  searchEdit = { type: "rename", id, value: item.name };
  renderSearchesView();
  const input = el("renameSearchInput");
  if (input) {
    input.focus();
    input.select();
  }
}
function cancelSearchEdit() {
  const id = searchEdit?.id;
  const action = searchEdit?.type === "rename" ? "rename" : "delete";
  searchEdit = null;
  clearSearchFeedback();
  renderSearchesView();
  focusSearchAction(id, action);
}
async function saveRenameSearch(id) {
  if (!searchEdit || searchEdit.type !== "rename" || searchEdit.id !== id)
    return;
  const input = el("renameSearchInput");
  const value = input?.value ?? searchEdit.value ?? "";
  searchEdit.value = value;
  clearSearchFeedback();
  const validatedName = validateSearchName(value);
  if (!validatedName.ok) {
    searchError = validatedName.error;
    renderSearchesView();
    el("renameSearchInput")?.focus();
    return;
  }
  const item = profile.searches.find((search) => search.id === id);
  if (!item) {
    searchEdit = null;
    searchError = "That saved search no longer exists.";
    renderSearchesView();
    return;
  }
  if (findSearchByName(profile.searches, validatedName.name, id)) {
    searchError = "A saved search with that name already exists.";
    searchEdit.value = value;
    renderSearchesView();
    el("renameSearchInput")?.focus();
    return;
  }
  searchBusy = "rename";
  renderSearchesView();
  let completed = false;
  try {
    if (me.user) {
      const result = await write({
        action: "search-rename",
        id,
        name: validatedName.name,
        revision: profile.searchesRevision,
      });
      applySearchMutationResult(result);
    } else {
      item.name = validatedName.name;
      item.updatedAt = new Date().toISOString();
      profile.searchesRevision = (profile.searchesRevision || 0) + 1;
      cacheProfile();
    }
    searchEdit = null;
    searchStatus = `Renamed saved search to “${validatedName.name}”.`;
    completed = true;
  } catch (e) {
    searchError = "Could not rename saved search. " + e.message;
    if (e.code === "stale-searches") {
      searchError += " Latest saved searches loaded.";
      searchEdit = null;
      await reloadAccountSearches();
    } else {
      searchEdit.value = value;
    }
  } finally {
    searchBusy = null;
    renderSearchesView();
    if (completed) focusSearchAction(id, "rename");
    else if (searchEdit) el("renameSearchInput")?.focus();
  }
}
function startDeleteSearch(id) {
  const item = profile.searches.find((search) => search.id === id);
  if (!item) return;
  clearSearchFeedback();
  searchEdit = { type: "delete", id };
  renderSearchesView();
  focusSearchAction(id, "confirm-delete");
}
async function confirmDeleteSearch(id) {
  if (!searchEdit || searchEdit.type !== "delete" || searchEdit.id !== id)
    return;
  clearSearchFeedback();
  const item = profile.searches.find((search) => search.id === id);
  if (!item) {
    searchEdit = null;
    searchError = "That saved search no longer exists.";
    renderSearchesView();
    return;
  }
  const name = item.name;
  searchBusy = "delete";
  renderSearchesView();
  let completed = false;
  try {
    if (me.user) {
      const result = await write({
        action: "search-delete",
        id,
        revision: profile.searchesRevision,
      });
      applySearchMutationResult(result);
    } else {
      profile.searches = profile.searches.filter(
        (search) => search.id !== id,
      );
      profile.searchesRevision = (profile.searchesRevision || 0) + 1;
      cacheProfile();
    }
    if (activeSearchId === id) {
      activeSearchId = null;
      activeSearchNotes = [];
    }
    searchEdit = null;
    searchStatus = `Deleted saved search “${name}”.`;
    completed = true;
    renderActiveSearch();
  } catch (e) {
    searchError = "Could not delete saved search. " + e.message;
    if (e.code === "stale-searches") {
      searchError += " Latest saved searches loaded.";
      searchEdit = null;
      await reloadAccountSearches();
    }
  } finally {
    searchBusy = null;
    renderSearchesView();
    if (completed) {
      if (!focusSearchAction(profile.searches[0]?.id, "run"))
        el("searchesHeading")?.focus();
    }
  }
}
function applySearchSettings(settings) {
  const normalized = normalizeSearchSettings(settings);
  const next = { ...normalized.settings };
  const notes = [...normalized.changes];
  if (next.low && !me.user) {
    next.low = false;
    notes.push("Low competition requires signing in, so it was turned off.");
  }
  el("query").value = next.q;
  profile.tech = [...next.tech];
  chips();
  el("first").checked = next.first;
  el("free").checked = next.free;
  el("low").checked = next.low;
  for (const key of choices) el(key).value = next[key];
  for (const key of metrics) el(key).value = next[key];
  return { settings: next, notes: [...new Set(notes)] };
}
function runSavedSearch(id) {
  const item = profile.searches.find((search) => search.id === id);
  if (!item) {
    searchError = "That saved search no longer exists. Refresh the list.";
    renderSearchesView();
    return;
  }
  const applied = applySearchSettings(item.settings);
  activeSearchId = item.id;
  activeSearchNotes = [
    ...new Set([...(item.notes || []), ...applied.notes]),
  ];
  searchEdit = null;
  clearSearchFeedback();
  view("discover");
  notify(`Running saved search “${item.name}”.`);
  el("activeSearch").focus({ preventScroll: true });
}
function renderActiveSearch() {
  const host = el("activeSearch");
  if (!host) return;
  if (current !== "discover" || !activeSearchId) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  const item = profile.searches.find((search) => search.id === activeSearchId);
  if (!item) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  const modified =
    searchSettingsKey(currentDiscoverSettings()) !==
    searchSettingsKey(item.settings);
  const notes = [
    ...new Set([...activeSearchNotes, ...(item.notes || [])]),
  ];
  host.hidden = false;
  host.innerHTML = `<div class="active-search-copy">
    <span class="active-search-label">Saved search</span>
    <strong>${esc(item.name)}</strong>
    <span class="active-search-state${modified ? "" : " ok"}">${
      modified
        ? "Modified – current filters differ from the saved search."
        : "Active – current filters match this saved search."
    }</span>
    ${notes.length ? `<span class="active-search-note">Adjusted when run: ${esc(notes.join(" "))}</span>` : ""}
  </div>
  <div class="active-search-actions">
    <button type="button" class="link" data-search-banner-action="restore">Run saved search</button>
    <button type="button" class="link" data-search-banner-action="dismiss">Dismiss</button>
  </div>`;
  icons();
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
  scheduleFeedLoad();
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
      prs +
      `<button class="claim" data-action="preview" aria-label="${label} for ${esc(ref)}">${label} →</button>`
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
    (links.incomplete ? "At least " : "") + links.count + " open linked PR" + (links.count === 1 ? "" : "s");
  if (!detail)
    return `<button class="hasPull" data-action="preview" aria-label="${label} for ${esc(ref)}">${label} →</button>`;
  return `<strong>${label}</strong>${links.pulls.map((pr) => `<a target="_blank" rel="noopener" href="${esc(pr.url)}">#${pr.number} · ${pr.referenced ? "Referenced · " : ""}${pr.isDraft ? "Draft · " : ""}${esc(pr.title)}</a>`).join("")}${links.incomplete ? "Some PR activity could not be checked. More links may exist." : links.count > links.pulls.length ? "Showing the first five. See GitHub for all links." : ""}<span class="hint">Includes closing links and recent PR references. Referenced PRs may be related work rather than a fix.</span>`;
}
function commentLabel(ref, snapshot) {
  const check = linkChecks.get(ref);
  if (Number.isInteger(check?.result?.comments)) return String(check.result.comments);
  if (check?.pending) return "…";
  return snapshot ? snapshot + " cached" : "Check comments";
}
function updateActivityNodes(ref) {
  for (const node of document.querySelectorAll("[data-comment-ref]")) {
    if (node.dataset.commentRef === ref)
      node.textContent = commentLabel(ref, Number(node.dataset.snapshot));
  }
  for (const node of document.querySelectorAll("[data-pull-ref]")) {
    if (node.dataset.pullRef === ref)
      node.innerHTML = pullStatus(ref, node.classList.contains("pullDetail"));
  }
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
        if (!linkChecks.get(ref)?.pending) return;
        const result = results[index];
        linkChecks.set(ref, {
          result,
          error,
          until: Date.now() + 30000,
        });
      });
      if (lowCompetition() && items.some((i) => batch.includes(issueRef(i))))
        render();
      batch.forEach(updateActivityNodes);
    };
    api("linked", batch).then(
      (results) => finish(results),
      (e) => finish([], e.message),
    );
  }
}

// Recheck visible cards when returning from GitHub or leaving the feed open.
function refreshVisibleActivity() {
  if (document.hidden || !me.user || current === "gsoc" || current === "searches") return;
  const data = current === "saved" ? profile.saved : items;
  const visible = [...document.querySelectorAll("#list article[data-index]")].filter(node => {
    const rect = node.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < innerHeight;
  }).map(node => data[node.dataset.index]).filter(Boolean);
  if (visible.length) checkLinks(visible);
}
document.addEventListener("visibilitychange", refreshVisibleActivity);
setInterval(refreshVisibleActivity, 30000);

function lowCompetition() {
  return (
    !!me.user &&
    (current === "discover"
      ? el("low").checked
      : current === "swoc" ? el("low").checked : current === "forYou" && profile.developer?.low)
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

  const prefs = current === "swoc" ? Object.fromEntries(params()) : current === "forYou" ? profile.developer : profile.prefs;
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

const statusLabels={"":"Not tracking",interested:"Interested",working:"Working on it",submitted:"PR submitted"};
function activityControls(i,marked) {
  if(!marked)return '';
  const row=normalizeActivity(profile.activity)[i.url]||{};
  return `<details class="issue-actions"><summary>Track contribution</summary>
    <label>Contribution status <select data-track="status" aria-label="Contribution status for ${esc(i.title)}">${contributionStates.map(value=>`<option value="${value}" ${row.status===value?'selected':''}>${statusLabels[value]}</option>`).join('')}</select></label>
    <label>Pull request link <input data-pr-url type="url" maxlength="250" placeholder="https://github.com/owner/repo/pull/123" value="${esc(row.prUrl||'')}" aria-label="Pull request link for ${esc(i.title)}"></label><button data-action="pr-link">Save PR link</button></details>`;
}
async function recordActivity(i,field,value) {
  const owner=me.user?.id, before=profile.activity;
  const previous=normalizeActivity(profile.activity)[i.url]||{feedback:'',status:'',prUrl:'',updatedAt:''};
  const change={action:'activity',url:i.url,field,value,previous};
  try {
    const updated=updateActivity(profile.activity,change);
    if(owner) {
      const result=await write(change);
      if(owner!==me.user?.id)return false;
      profile.activity=normalizeActivity(result.activity);
    }else {
      profile.activity=updated;
      if(!cacheProfile()){profile.activity=before;return false;}
    }
    cacheProfile();render();notify('Preferences saved.');return true;
  }catch(error){notify(error.message);return false;}
}
el('list').addEventListener('change',async event=>{
  if(!event.target.matches('[data-track]'))return;
  const item=(current==='saved'?profile.saved:items)[event.target.closest('article').dataset.index];
  event.target.disabled=true;
  if(!await recordActivity(item,'status',event.target.value))render();
});
function render() {
  if (["searches", "gsoc"].includes(current)) return;
  el("count").textContent = profile.saved.length;
  if (current === "discover") renderActiveSearch();
  const data = current === "saved" ? profile.saved : items;
  const speed = speedFilter(data);
  const low = lowCompetition();
  checkLinks(low ? data.filter((i) => i.assigned === 0) : data);
  const empty = low && data.length ? competitionSummary(data) : null;
  el("list").innerHTML =
    data
      .map((i) => {
        const k=data.indexOf(i);
        if (low && competition(i) !== "clear") return "";
        if (speed && !speed.matches.has(i.repo)) return "";
        const marked = profile.saved.some((j) => j.url === i.url);
        const personal = current === "forYou";
        const tags = [
          ...new Set(personal ? i.labels : [...i.matches, ...i.labels]),
        ];
        const tagMarkup = t => `<span class="tag ${/good first/i.test(t) ? "good" : /bug/i.test(t) ? "bug" : i.matches.includes(t) ? "match" : ""}">${esc(t)}</span>`;
        const compactTags = tags.slice(0,3).map(tagMarkup).join('') + (tags.length>3 ? `<details class="label-overflow"><summary aria-label="Show ${tags.length-3} more ${tags.length===4?'label':'labels'} for ${esc(i.title)}">+${tags.length-3} ${tags.length===4?'label':'labels'}</summary><div class="tags">${tags.slice(3).map(tagMarkup).join('')}</div></details>` : '');
        const checkedDate = i.indexCheckedAt ? new Date(i.indexCheckedAt) : null;
        const checkedValid = checkedDate && Number.isFinite(checkedDate.getTime());
        const freshness = checkedValid ? `<time datetime="${esc(checkedDate.toISOString())}" title="Last checked ${esc(checkedDate.toLocaleString())}" aria-label="Last checked ${esc(checkedDate.toLocaleString())}">Checked ${ago(checkedDate.toISOString())}</time>` : 'Availability not checked yet';
        const reason =
          personal && i.matches.length
            ? `<div class="reason">${icon("sparkles")} Matches ${esc(i.matches.join(" · "))}</div>`
            : "";
        const explanationBtn = personal
          ? `<button class="why-btn right" data-action="why" aria-label="Why this issue? ${esc(i.title)}" style="padding: 6px 10px; font-size: 12px; background: var(--soft); border: 1px solid var(--line); border-radius: 7px; color: var(--ink);">${icon("information")} Why?</button>`
          : "";
        const issueLabel = `${esc(i.repo)} #${i.number} ${esc(i.title)}`;
        return `<article data-index="${k}"><div class="repo row"><img alt="" loading="lazy" decoding="async" width="22" height="22" src="https://avatars.githubusercontent.com/${esc(i.repo.split("/")[0])}?s=48"><span>${esc(i.repo)} <span class="issue-number">#${i.number}</span></span><button class="right ${marked ? "marked" : ""}" data-action="save" aria-label="${marked ? "Remove bookmark" : "Save issue"}: ${issueLabel}">${icon("bookmark")}</button></div>
 <button class="title" data-action="preview">${esc(i.title)}</button>${reason}${speed ? `<div class="reason">Medians · ${speed.matches.get(i.repo)}</div>` : ""}${explanationBtn}<div class="tags">${me.user ? `<span class="pullBadge" data-pull-ref="${esc(issueRef(i))}">${pullStatus(issueRef(i))}</span>` : ""}${compactTags}</div>
 <div class="meta"><span>${icon("clock")}${ago(i.date)}</span><span>${icon("message-square")}<span data-comment-ref="${esc(issueRef(i))}" data-snapshot="${Number(i.comments)}">${commentLabel(issueRef(i), i.comments)}</span></span><span>${icon("user-round")}${i.assigned ? "Assigned" : "Unassigned"}</span><button class="link right" data-action="metrics" aria-label="Repository insights for ${esc(i.repo)} (issue #${i.number})">${icon("activity")}Insights</button><a href="${esc(i.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(i.repo)} issue #${i.number} on GitHub (opens in a new tab)">GitHub ${icon("arrow-up-right")}</a></div>
 ${i.searchReasons?.length ? `<p class="reason">${esc(i.searchReasons.join(" · "))}</p>` : ""}
 ${activityControls(i,marked)}
 <p class="hint freshness">${freshness}</p><div class="explanation-section" hidden></div></article>`;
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
  const announce = el("limitAnnounce");
  let announced = "";
  announce.textContent = "";
  function announceOnce(kind, message) {
    if (announced === kind) return;
    announced = kind;
    const apply = () => {
      if (!banner.hidden && announced === kind)
        announce.textContent = message;
    };
    if (kind === "limit") setTimeout(apply, 30);
    else apply();
  }
  function tick() {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    retry.disabled = seconds > 0;
    const message =
      text +
      (seconds > 0
        ? "GitHub rate limit reached. Retry in " +
          Math.floor(seconds / 60) +
          ":" +
          String(seconds % 60).padStart(2, "0") +
          "."
        : "You can retry your search now.");
    el("limitText").textContent = message;
    announceOnce(seconds > 0 ? "limit" : "ready", message);
    if (seconds <= 0) clearInterval(limitTimer);
  }
  limitTimer = setInterval(tick, 1000);
  tick();
}
function refreshFilterSections() {
  const type=el('type').value;
  const age=el('age').selectedOptions[0]?.textContent || 'Any time';
  const issueCount=Number(type!=='All types')+Number(el('age').value!=='0');
  el('issueFiltersSummary').textContent=(type==='All types'?'Any type':type)+' · '+(el('age').value==='0'?'Any date':age);
  el('issueFilters').classList.toggle('has-active-filters',issueCount>0);
  const count=metrics.filter(key=>Number(el(key).value)>0).length;
  el('maintainerFiltersSummary').textContent=count ? count+' active '+(count===1?'limit':'limits') : 'Any response time';
  el('maintainerFilters').classList.toggle('has-active-filters',count>0);
}
async function load(next = false, alreadySaved = false) {
  refreshFilterSections();
  el("coverage").hidden = true;
  clearTimeout(filterTimer);
  const n = ++request;
  feedAbort?.abort();
  const controller = feedAbort = new AbortController();
  clearInterval(limitTimer);
  el("searchLimit").hidden = true;
  el("more").hidden = true;
  if (current === "gsoc") {
    el("list").setAttribute("aria-busy", "false");
    return;
  }
  if (current === "searches") {
    el("list").setAttribute("aria-busy", "false");
    renderSearchesView();
    return;
  }
  if (!next) {
    el("competition").hidden = true;
    el("speedSummary").hidden = true;
    speedLimit = 5;
  }
  if (current === "saved") {
    el("list").setAttribute("aria-busy", "false");
    render();
    return;
  }
  if (current === "forYou" && !profile.developer) {
    items = [];
    el("list").setAttribute("aria-busy", "false");
    el("list").innerHTML =
      '<div class="message">Your recommendations will appear here once you save your profile.</div>';
    return;
  }
  if (current === "swoc" && !swocCatalog) {
    void api("swoc").then(catalog => {
      if (n !== request) return;
      swocCatalog = catalog;
      el("swocSource").innerHTML = `${esc(catalog.season)} · ${catalog.projects.length} repositories · Snapshot ${esc(catalog.updatedAt.slice(0,10))}. <a href="https://www.swoc.in/projects" target="_blank" rel="noopener noreferrer">Official list</a>`;
    }).catch(e => {
      if (n === request) notify("Project list unavailable. " + e.message);
    });
  }
  const p = current === "forYou" ? feedParams(profile.developer) : params();
  if (current === "discover") {
    profile.prefs = Object.fromEntries(p);
    persist(alreadySaved);
    renderActiveSearch();
  }
  el("list").setAttribute("aria-busy", "true");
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
  if (!next && !me.user && !metrics.some(k => p.get(k))) p.set("preview","1");
  try {
    const r = await api((current === "swoc" ? "swoc/issues?" : "search?") + p, undefined, controller.signal);
    if (request !== n) return;
    if (r.preview) page = 0;
    else if (next && !r.retryAt) page++;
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
      fresh.splice(0, fresh.length, ...rankPersonalIssues(fresh, profile.developer, me.user?.id));
    items.push(...fresh);
    if (current === "swoc") items.sort((a,b)=>el("sort").value === "Discussion" ? a.comments-b.comments : Date.parse(el("sort").value === "Updated" ? b.updated : b.date)-Date.parse(el("sort").value === "Updated" ? a.updated : a.date));
    render();
    if (!items.length && r.coverage?.unknownRepositories) {
      el("coverage").textContent = "Repository checks are incomplete. Retry after GitHub becomes available.";
      el("coverage").hidden = false;
      el("list").innerHTML = '<div class="message">Could not verify qualifying repositories.</div>';
    }
    if (r.indexed) {
      el("coverage").hidden=false;
      el("coverage").textContent="Searching "+r.coverage.issues+" indexed issues across "+r.coverage.repositories+(current === "swoc" ? " SWOC repositories" : " repositories with 2,000+ stars")+". Updated "+new Date(r.updatedAt).toLocaleString()+". Coverage is sampled and may omit issues.";
    }
    if (r.preview || (!items.length && r.more && !r.retryAt)) {
      const scope = current === "swoc" ? "SWOC" : "repositories with 2,000+ stars";
      el("coverage").textContent = r.preview
        ? "Quick preview from selected " + (current === "swoc" ? "SWOC projects" : "repositories with 2,000+ stars") + ". Search more projects below."
        : r.coverage?.unknownRepositories
          ? "Some repository checks failed. More issues may be available after retrying."
          : r.coverage?.excludedByStars
          ? r.coverage.excludedByStars + " candidates in this batch were below the 2,000-star minimum. Search the next batch."
          : "More results may be available in " + scope + ".";
      el("coverage").hidden = false;
      if (!items.length) el("list").innerHTML = '<div class="message">No matches in this batch.</div>';
    }
    el("more").hidden = !r.more;
    if (r.retryAt) showSearchLimit(r.retryAt, next, true);
    else if (r.stale) notify("Showing cached public issues while refreshing GitHub data. Availability may have changed.");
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
      el("list").setAttribute("aria-busy", "false");
      el("more").disabled = false;
      el("more").textContent = page === 0 ? "Search beyond preview" : "Load more";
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
    ${d.tech.length > 1 ? "<p>Each page prioritizes matching skills and contribution preferences, with repository variety and daily personalized ordering among similar matches.</p>" : ""}
    <p class="hint">These are your saved profile defaults. Current Discover filters and saved searches are separate and do not change them.</p>`
    : "<p>Save your skills and contribution preferences to start receiving recommendations.</p>";
  el("editFeed").textContent = d ? "Edit profile" : "Set up profile";
}
function view(tab, alreadySaved = false) {
  dialogVersion++;
  if (current === "swoc" && tab !== "swoc") {
    swocSettings = currentDiscoverSettings();
    if (discoverBeforeSwoc) applySearchSettings(discoverBeforeSwoc);
  } else if (current !== "swoc" && tab === "swoc") {
    discoverBeforeSwoc = currentDiscoverSettings();
    applySearchSettings(swocSettings || {...discoverBeforeSwoc,first:false,free:false,low:false});
  }
  current = tab;
  if (tab !== "searches") searchEdit = null;
  for (const id of ["discover", "forYou", "saved", "searches", "quickWins", "swoc", "gsoc"]) {
    el(id).classList.toggle("active", id === tab);
    if (id === tab) el(id).setAttribute("aria-current", "page");
    else el(id).removeAttribute("aria-current");
  }
  for (const x of ["aside", "#hero", "#sort", "#filters"])
    $(x).hidden = !["discover","swoc"].includes(tab);
  el("swocPanel").hidden = tab !== "swoc";
  el("hero").classList.toggle("compact-search", tab === "swoc");
  el("gsocPanel").hidden = tab !== "gsoc";
  el("feedProfile").hidden = tab !== "forYou";
  if (tab === "forYou") showCriteria(profile.developer);
  const searchesTab = tab === "searches";
  $(".layout").hidden = searchesTab || tab === "gsoc";
  $(".layout").style.display = tab === "saved" ? "block" : "";
  $(".layout").style.marginTop = tab !== "discover" ? "30px" : "";
  el("searchesView").hidden = !searchesTab;
  el("heading").textContent = {
    saved: "Saved issues",
    forYou: "For You",
    searches: "Saved searches",
    discover: "Open issues",
    swoc: "SWoC issues",
    gsoc: "GSoC",
  }[tab];
  if (searchesTab) renderSearchesView();
  renderActiveSearch();
  load(false, alreadySaved);
  if(tab === "gsoc") el("gsocHeading").focus();
}
el("gsocDiscover").onclick = () => view("discover");
for (const id of ["discover", "forYou", "saved", "searches", "swoc", "gsoc"])
  el(id).onclick = () => view(id);
el("editFeed").onclick = editProfile;
function openFilters(open, focus = true) {
  const panel = $("aside");
  panel.classList.toggle("show", open);
  el("filters").setAttribute("aria-expanded", String(open));
  if (!focus) return;
  if (open) el("filterHeading").focus();
  else el("filters").focus();
}
el("filters").onclick = () =>
  openFilters(!$("aside").classList.contains("show"));
el("closeFilters").onclick = () => openFilters(false);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || dialog.open) return;
  const panel = $("aside");
  if (!panel.classList.contains("show")) return;
  if (
    e.target instanceof Node &&
    (panel.contains(e.target) || e.target === el("filters"))
  ) {
    e.preventDefault();
    openFilters(false);
  }
});
el("search").onsubmit = (e) => {
  e.preventDefault();
  load();
};
for (const id of [...choices, ...checks, ...metrics])
  el(id).onchange = () => { refreshFilterSections(); scheduleFeedLoad(); };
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
el("saveSearch").onsubmit = (e) => {
  e.preventDefault();
  createSavedSearch();
};
el("savedSearchesList").addEventListener("click", (e) => {
  const button = e.target.closest("[data-search-action]");
  if (!button) return;
  const id = button.closest("[data-search-id]")?.dataset.searchId;
  const action = button.dataset.searchAction;
  if (action === "run") runSavedSearch(id);
  else if (action === "rename") startRenameSearch(id);
  else if (action === "delete") startDeleteSearch(id);
  else if (action === "cancel-edit") cancelSearchEdit();
  else if (action === "confirm-delete") confirmDeleteSearch(id);
});
el("savedSearchesList").addEventListener("submit", (e) => {
  const form = e.target.closest(".rename-search");
  if (!form) return;
  e.preventDefault();
  saveRenameSearch(form.dataset.searchId);
});
el("savedSearchesList").addEventListener("input", (e) => {
  if (e.target.id === "renameSearchInput" && searchEdit?.type === "rename")
    searchEdit.value = e.target.value;
});
el("activeSearch").addEventListener("click", (e) => {
  const button = e.target.closest("[data-search-banner-action]");
  if (!button) return;
  if (button.dataset.searchBannerAction === "restore" && activeSearchId)
    runSavedSearch(activeSearchId);
  else if (button.dataset.searchBannerAction === "dismiss") {
    activeSearchId = null;
    activeSearchNotes = [];
    renderActiveSearch();
    const heading = el("heading");
    heading.setAttribute("tabindex", "-1");
    heading.focus();
  }
});
function formatInsightHours(hours) {
  if (!Number.isFinite(hours) || hours < 0) return "Unavailable";
  if (hours === 0) return "0 hours";
  if (hours < 24) return Math.round(hours * 10) / 10 + " hours";
  return Math.round((hours / 24) * 10) / 10 + " days";
}
function insightMetric(label, metric) {
  let value = "Unavailable",
    sample = "Unavailable",
    status = "unavailable";
  if (metric && typeof metric === "object") {
    if (!Number.isFinite(metric.n)) {
      value = "Unavailable";
      sample = "Unavailable";
      status = "unavailable";
    } else if (metric.n < 3 || !Number.isFinite(metric.h)) {
      value = "Insufficient data";
      sample =
        metric.n + " observation" + (metric.n === 1 ? "" : "s");
      status = "insufficient";
    } else {
      value = formatInsightHours(metric.h);
      sample = metric.n + " observations";
      status = "ready";
    }
  }
  return `<div class="insight-metric" data-status="${status}">
    <dt>${esc(label)}</dt>
    <dd><strong>${esc(value)}</strong><span class="sample-size">${esc(sample)}</span></dd>
  </div>`;
}
function renderInsights(r) {
  const ctx = r?.context && typeof r.context === "object" ? r.context : {};
  const stars =
    Number.isFinite(ctx.stars) && ctx.stars >= 0
      ? Number(ctx.stars).toLocaleString("en-US")
      : "Unavailable";
  const language =
    typeof ctx.language === "string" && ctx.language.trim()
      ? esc(ctx.language.trim())
      : "Unavailable";
  const openIssues =
    Number.isFinite(ctx.openIssues) && ctx.openIssues >= 0
      ? Number(ctx.openIssues).toLocaleString("en-US")
      : "Unavailable";
  let recent = "Unavailable";
  const activityTime = Date.parse(ctx.recentActivity);
  if (Number.isFinite(activityTime)) {
    const iso = new Date(activityTime).toISOString();
    recent = `<time datetime="${esc(iso)}">${esc(iso.slice(0, 10))} · ${esc(ago(iso))}</time>`;
  }
  const ext = r?.external && typeof r.external === "object" ? r.external : null;
  let rate = "Unavailable",
    summary = "External contributor PR data unavailable.",
    meter = "",
    threshold = "";
  if (
    ext &&
    Number.isFinite(ext.merged) &&
    Number.isFinite(ext.total)
  ) {
    summary = `${esc(ext.merged)} of ${esc(ext.total)} eligible closed PRs from outside contributors merged.`;
    if (ext.percent === null || !Number.isFinite(ext.percent)) {
      rate = "Insufficient data";
      threshold =
        ext.total < 3 ? "At least 3 eligible outside PRs are needed. " : "";
    } else {
      rate = Number(ext.percent) + "%";
      meter = `<meter min="0" max="100" value="${Number(ext.percent)}" aria-label="External contributor merge rate"></meter>`;
    }
  }
  const mergeCount = Number.isFinite(r?.mergeCount)
    ? r.mergeCount
    : Number.isFinite(r?.merge?.n)
      ? r.merge.n
      : null;
  const prTotal = Number.isFinite(r?.total) ? r.total : null;
  const overall =
    mergeCount !== null && prTotal !== null
      ? `Merged closed PRs: <b>${esc(mergeCount)} of ${esc(prTotal)}</b> <span class="sample-size">sample size: ${esc(prTotal)} closed PRs</span>`
      : `Merged closed PRs: <b>Unavailable</b> <span class="sample-size">sample size: Unavailable</span>`;
  return `${
    r?.partial
      ? '<p class="insight-warning" role="status">Some GitHub data was unavailable for this repository. Values marked Unavailable could not be fetched.</p>'
      : ""
  }
  <section class="insight-section" aria-labelledby="contextTitle">
    <h3 id="contextTitle">Repository context</h3>
    <dl class="insight-context">
      <div><dt>Stars</dt><dd>${esc(stars)}</dd></div>
      <div><dt>Primary language</dt><dd>${language}</dd></div>
      <div><dt>Open issues</dt><dd>${esc(openIssues)}</dd></div>
      <div><dt>Recent activity</dt><dd>${recent}</dd></div>
    </dl>
  </section>
  <section class="insight-section" aria-labelledby="metricsTitle">
    <h3 id="metricsTitle">Response and delivery times</h3>
    <dl class="insight-metrics">
      ${insightMetric("Median first team reply time", r?.response)}
      ${insightMetric("Median issue closure time", r?.closure)}
      ${insightMetric("Median first PR review time", r?.review)}
      ${insightMetric("Median PR merge time", r?.merge)}
    </dl>
  </section>
  <section class="acceptance" aria-labelledby="rateTitle">
    <h3 id="rateTitle">External contributor PR merge rate</h3>
    <div class="rate">${esc(rate)}</div>
    ${meter}
    <div>${summary}</div>
    <div class="lowHelp">${threshold}Based on closed PRs from the recent sample. GitHub author associations approximate outside contributors; bots are excluded.</div>
  </section>
  <section class="insight-section" aria-labelledby="overallTitle">
    <h3 id="overallTitle">Overall closed pull requests</h3>
    <p class="overall-merge">${overall}</p>
  </section>
  <div class="insight-notes">
    <h3>About these figures</h3>
    <ul>
      <li>Closure uses non-PR issues among the 100 most recently updated closed issues and PRs. A closed issue may have been declined or closed without a fix.</li>
      <li>Merge time uses merged PRs among the 50 most recently updated closed PRs. Open PRs are excluded.</li>
      <li>First team reply and first PR review sample up to five external reports and five external PRs from those sets, examining only the first 100 comments or reviews per item.</li>
      <li>Team membership approximates GitHub owner, member and collaborator associations; it is not an authoritative roster. Bots and unclassified authors are excluded from external samples.</li>
      <li>The external merge rate counts human authors with NONE, FIRST_TIMER, FIRST_TIME_CONTRIBUTOR or CONTRIBUTOR associations. Each closed PR counts once; repeat contributors are not deduplicated.</li>
      <li>At least 3 observations are needed for a median or percentage. Insufficient data is shown separately from zero. Historical statistics describe only this recent sample and cannot predict a particular issue or pull request.</li>
      <li>Open issues uses GitHub's repository open issue count, which also includes open pull requests.</li>
    </ul>
  </div>`;
}
function loadInsights(repo) {
  const existing = insightCache.get(repo);
  if (existing?.value && existing.until > Date.now())
    return Promise.resolve(existing.value);
  if (existing?.promise) return existing.promise;
  const promise = api("insights?" + new URLSearchParams({ repo })).then(
    (value) => {
      if (insightCache.size > 50)
        insightCache.delete(insightCache.keys().next().value);
      insightCache.set(repo, { value, until: Date.now() + 300000 });
      return value;
    },
    (error) => {
      if (insightCache.get(repo)?.promise === promise)
        insightCache.delete(repo);
      throw error;
    },
  );
  insightCache.set(repo, { promise });
  return promise;
}
async function openInsights(issue) {
  if (!issue?.repo) return;
  const repo = issue.repo;
  const repoPath = String(repo)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  popup(
    `<section class="insights" data-repo="${esc(repo)}" aria-labelledby="insightsTitle">
    <div class="insights-head"><h2 id="insightsTitle">Repository insights</h2>
    <a class="repoLink" href="https://github.com/${esc(repoPath)}" target="_blank" rel="noopener" aria-label="Open ${esc(repo)} repository on GitHub (opens in a new tab)">${esc(repo)} ${icon("arrow-up-right")}</a></div>
    <div id="stats" role="status" aria-live="polite"><p>Checking review and merge history…</p></div>
  </section>`,
  );
  dialogIssue = issue;
  const target = el("stats");
  const version = dialogVersion;
  try {
    const r = await loadInsights(repo);
    if (
      !dialog.open ||
      version !== dialogVersion ||
      dialogIssue?.repo !== repo ||
      !target.isConnected
    )
      return;
    target.setAttribute("aria-live", "off");
    target.innerHTML = renderInsights(r);
    icons();
  } catch (e) {
    if (
      !dialog.open ||
      version !== dialogVersion ||
      dialogIssue?.repo !== repo ||
      !target.isConnected
    )
      return;
    target.setAttribute("aria-live", "off");
    target.innerHTML = `<p class="insight-warning" role="alert">Could not load repository insights: ${esc(e.message)}</p>`;
  }
}
async function showDetails(i) {
  const version = ++dialogVersion;
  let md;
  try { md = await loadMarkdown(); }
  catch {
    if (version === dialogVersion) notify("Could not load the issue preview. Please retry.");
    return;
  }
  if (version !== dialogVersion) return;
  checkLinks([i]);
  popup(
    `<div class="preview-head">${icon("circle-dot")} ${esc(i.repo)} #${i.number}</div>
    <section class="reader" tabindex="0" aria-labelledby="issueTitle"><h2 id="issueTitle">${esc(i.title).replace(/`([^`]+)`/g, "<code>$1</code>")}</h2>
    <div class="pullDetail" data-pull-ref="${esc(issueRef(i))}">${pullStatus(issueRef(i), true)}</div>
    ${i.indexCheckedAt ? '<p id="liveAvailability" role="status">Checking current availability…</p>' : ""}
    <details id="repositoryGuide" class="repository-guide"><summary>Contribution guide & setup</summary><div id="guideContent">Open to load repository guidance.</div></details>
    <div class="markdown">${md.render(i.body || "No description provided.")}</div>
    ${i.body?.length >= 6000 ? "<p>Preview limited to 6,000 characters. Continue on GitHub.</p>" : ""}</section>
    <footer><button class="link" data-action="metrics" aria-label="Repository insights for ${esc(i.repo)}">${icon("activity")}Insights</button><a class="primary" href="${esc(i.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(i.repo)} issue #${i.number} on GitHub (opens in a new tab)">Open on GitHub ${icon("arrow-up-right")}</a></footer>`,
    true,
  );
  previewIssue = i;
  const guide=el('repositoryGuide'),guideContent=el('guideContent'),guideVersion=dialogVersion;
  if(guide) guide.addEventListener('toggle',async()=>{
    if(!guide.open||guide.dataset.loaded)return;
    guide.dataset.loaded='pending';guideContent.textContent='Loading repository guidance…';
    try {
      const data=await api('repository-guide?'+new URLSearchParams({repo:i.repo}));
      if(!guide.isConnected||guideVersion!==dialogVersion)return;
      const link=(url,label)=>url?`<a href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`:'';
      guideContent.innerHTML=`<div class="guide-links">${link(data.readme,'README')}${link(data.contributing,'Contributing guidelines')}${link(data.codeOfConduct,'Code of conduct')}${link(data.homepage,'Repository homepage')}</div>${data.setup?`<pre class="setup-excerpt">${esc(data.setup)}</pre><p class="hint">Excerpt from the repository README. Review the full instructions before running commands.</p>`:'<p>No setup section detected. Check the repository README for instructions.</p>'}${!data.contributing?'<p class="hint">No contribution guidelines found by GitHub.</p>':''}`;
      guide.dataset.loaded='done';
    }catch(error){if(guide.isConnected){guideContent.textContent='Guidance unavailable. Close and reopen to retry. '+error.message;delete guide.dataset.loaded;}}
  });
  const availability=el("liveAvailability"), captured=dialogVersion;
  if(availability) void api("availability?"+new URLSearchParams({ref:issueRef(i)})).then(status=>{
    if(!availability.isConnected||captured!==dialogVersion)return;
    const ref = issueRef(i);
    const previous = linkChecks.get(ref)?.result;
    if (!previous?.checkedAt || status.checkedAt >= previous.checkedAt) {
      const result = {...status.linked, comments:status.linked?.comments ?? status.comments, checkedAt:status.checkedAt};
      linkChecks.set(ref, {result, until:Date.now()+30000});
      updateActivityNodes(ref);
      if (lowCompetition()) render();
    }
    const changed=status.state!=="open"||status.assigned!==i.assigned;
    availability.textContent=(changed?"Status changed · ":"")+ (status.state==="closed"?"Closed":status.assigned?"Assigned":"Open · Unassigned")+
      " · Checked "+new Date(status.checkedAt).toLocaleTimeString()+
      (Number.isInteger(status.comments) ? " · "+status.comments+" comments" : "")+
      (Array.isArray(status.linked?.claims) ? " · "+status.linked.claims.length+" claim signals" : " · Claim status unavailable");
  }).catch(()=>{if(availability.isConnected&&captured===dialogVersion)availability.textContent="Live check unavailable. Indexed status may be out of date. Confirm on GitHub.";});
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
  enhanceCodeBlocks();
}
el("list").onclick = async (e) => {
  const action = e.target.closest("button")?.dataset.action;
  if (!action) return;
  const i = (current === "saved" ? profile.saved : items)[
    e.target.closest("article").dataset.index
  ];
  if(action==='pr-link') {
    const button=e.target.closest('button');button.disabled=true;
    const value=e.target.closest('article').querySelector('[data-pr-url]').value.trim();
    await recordActivity(i,'prUrl',value);
    if(button.isConnected)button.disabled=false;
    return;
  }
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
    let html = `<div class="explanation-dialog"><h3 id="dialogTitle">Why this issue?</h3>`;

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

  if (action === "preview" || action === "details") {
    showDetails(i);
    return;
  }
  if (action === "metrics") {
    openInsights(i);
    return;
  }
};
function theme(n) {
  document.body.classList.toggle("night", n);
  el("theme").innerHTML = icon(n ? "sun" : "moon");
  el("theme").setAttribute("aria-pressed", String(n));
  el("theme").title = n ? "Switch to light theme" : "Switch to dark theme";
  icons();
}
let darkTheme = false;
try {
  darkTheme = localStorage.theme === "dark";
} catch {}
theme(darkTheme);
el("theme").onclick = () => {
  const n = !document.body.classList.contains("night");
  try {
    localStorage.theme = n ? "dark" : "light";
  } catch {}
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
  } else if (current === "swoc") load();
  else view("discover", alreadySaved);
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
    <p class="hint">These are your saved profile defaults for For You and <strong>Use profile</strong>. The current Discover search and saved searches are separate; running or renaming a saved search never changes these defaults.</p>
    <div class="group">
      <div class="row"><strong>Skills and technologies</strong><small class="right" id="skillCount" role="status" aria-live="polite"></small></div>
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
    <p class="hint">Saving updates these profile defaults and applies them to Discover while keeping the current keyword. It does not change saved searches. Select <strong>Use profile</strong> in Filters to restore these defaults anytime.</p>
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
    clearSession();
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
    await finishLogin();
    me = await api("me");
  } catch (e) {
    notify(e.message);
  }
  el("login").innerHTML =
    github +
    `<span class="login-name">${esc(me.user?.login || "Sign in with GitHub")}</span>`;
  el("login").classList.toggle("signed-in", !!me.user);
  if (!me.user) {
    el("login").title = "Sign in with GitHub";
    el("login").setAttribute("aria-label", "Sign in with GitHub");
  }
  el("login").onclick = () => {
    if (me.user) {
      editProfile();
    } else if (me.enabled) startLogin().catch((error) => notify(error.message));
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
  el("filterSourceNote").textContent = me.user
    ? "Search filters · profile defaults stay separate."
    : "Search filters · saved in this browser.";
  const loadIssues = [];
  const rawProfile = me.profile ?? loadCachedProfile(me.user?.id, loadIssues);
  profile = normalizeStoredProfile(rawProfile, loadIssues);
  searchDataIssues = loadIssues;
  el("useProfile").hidden = !me.user || !profile.developer;
  if (me.user) {
    el("login").title = "Edit developer profile";
    el("login").setAttribute(
      "aria-label",
      `Developer profile for @${me.user.login}`,
    );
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
    el("query").value = p.q ?? "";
  }
  el("count").textContent = profile.saved.length;
  el("searchCount").textContent = profile.searches.length;
  chips();
  renderSearchesView();
  icons();
  await load();
  if (me.user && !p) void detect();
}
init();
