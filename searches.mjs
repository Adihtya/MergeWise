export const MAX_SAVED_SEARCHES = 25;
export const MAX_SEARCH_NAME = 60;
export const SEARCH_CHECKS = ["first", "free", "low"];
export const SEARCH_METRICS = ["response", "review", "merge"];
export const SEARCH_CHOICES = {
  type: ["All types", "Bug", "Feature", "Documentation"],
  age: ["0", "1", "7", "30"],
  sort: ["Newest", "Updated", "Discussion"],
};
export const SEARCH_METRIC_VALUES = ["", "6", "24", "72", "168", "720"];
const TECH_LIMIT = 5;
const TECH_LENGTH = 30;
const QUERY_LENGTH = 100;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const SETTING_KEYS = new Set([
  "q",
  "tech",
  "first",
  "free",
  "low",
  "type",
  "age",
  "sort",
  ...SEARCH_METRICS,
]);
const CHECK_LABELS = {
  first: "Good first issue",
  free: "Unassigned only",
  low: "Low competition",
};
const CHOICE_LABELS = {
  type: "issue type",
  age: "date posted",
  sort: "sort order",
};
const METRIC_LABELS = {
  response: "first team reply",
  review: "first PR review",
  merge: "PR merge",
};

const plainObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const shorten = (value, length = 28) => {
  const text = Array.from(String(value ?? "")).slice(0, length).join("");
  return text.length < Array.from(String(value ?? "")).length
    ? text + "…"
    : text;
};
const sanitizeTechnology = (value) =>
  Array.from(
    String(value ?? "")
      .trim()
      .replace(/[^\p{L}\p{N} .#+_-]/gu, "")
      .trim(),
  )
    .slice(0, TECH_LENGTH)
    .join("");

export function validateSearchName(value) {
  if (typeof value !== "string")
    return { ok: false, error: "Enter a name for this saved search." };
  const name = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name)
    return { ok: false, error: "Enter a name for this saved search." };
  if (Array.from(name).length > MAX_SEARCH_NAME)
    return {
      ok: false,
      error: `Use ${MAX_SEARCH_NAME} characters or fewer for the search name.`,
    };
  return { ok: true, name };
}

function normalizeCheck(raw, key, changes) {
  if (raw === undefined || raw === null) return false;
  if (raw === true || raw === 1 || raw === "1" || raw === "true") return true;
  if (
    raw === false ||
    raw === 0 ||
    raw === "0" ||
    raw === "" ||
    raw === "false"
  )
    return false;
  changes.push(
    `${CHECK_LABELS[key]} had an unsupported value and was turned off.`,
  );
  return false;
}

export function normalizeSearchSettings(raw) {
  const changes = [];
  const input = plainObject(raw) ? raw : {};
  if (raw !== undefined && raw !== null && !plainObject(raw))
    changes.push("Saved search filters could not be read and were reset.");
  if (plainObject(raw)) {
    const ignored = Object.keys(raw).filter((key) => !SETTING_KEYS.has(key));
    if (ignored.length)
      changes.push(
        `Unsupported setting${ignored.length === 1 ? "" : "s"} ignored: ${ignored
          .slice(0, 4)
          .map((key) => shorten(key, 20))
          .join(", ")}${ignored.length > 4 ? "…" : ""}.`,
      );
  }

  let q = "";
  if (input.q !== undefined && input.q !== null) {
    if (typeof input.q !== "string") {
      changes.push("The search keyword was not readable and was cleared.");
    } else {
      q = input.q.trim();
      const chars = Array.from(q);
      if (chars.length > QUERY_LENGTH) {
        q = chars.slice(0, QUERY_LENGTH).join("");
        changes.push(
          `The search keyword was shortened to ${QUERY_LENGTH} characters.`,
        );
      }
    }
  }

  let tech = [];
  if (input.tech !== undefined && input.tech !== null) {
    if (!Array.isArray(input.tech)) {
      changes.push("The selected technologies were not readable and were cleared.");
    } else {
      const seen = new Set();
      let adjusted = false,
        removed = false;
      for (const value of input.tech) {
        if (typeof value !== "string") {
          adjusted = true;
          continue;
        }
        const clean = sanitizeTechnology(value);
        if (!clean) {
          adjusted = true;
          continue;
        }
        if (clean !== value.trim()) adjusted = true;
        const key = clean.toLowerCase();
        if (seen.has(key)) {
          adjusted = true;
          continue;
        }
        seen.add(key);
        tech.push(clean);
      }
      if (tech.length > TECH_LIMIT) {
        removed = true;
        tech = tech.slice(0, TECH_LIMIT);
      }
      if (adjusted)
        changes.push(
          "Unsupported or duplicate technologies were removed when the search was loaded.",
        );
      if (removed)
        changes.push(
          `Only ${TECH_LIMIT} technologies can be saved; extra technologies were removed.`,
        );
    }
  }

  const settings = {
    q,
    tech,
    first: normalizeCheck(input.first, "first", changes),
    free: normalizeCheck(input.free, "free", changes),
    low: normalizeCheck(input.low, "low", changes),
    type: "All types",
    age: "0",
    sort: "Newest",
    response: "",
    review: "",
    merge: "",
  };
  for (const key of Object.keys(SEARCH_CHOICES)) {
    const value = input[key];
    if (value === undefined || value === null || value === "") continue;
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text === "string" && SEARCH_CHOICES[key].includes(text))
      settings[key] = text;
    else
      changes.push(
        `The saved ${CHOICE_LABELS[key]} (${shorten(value)}) is no longer available; using the default.`,
      );
  }
  for (const key of SEARCH_METRICS) {
    const value = input[key];
    if (value === undefined || value === null || value === "") continue;
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text === "string" && SEARCH_METRIC_VALUES.includes(text))
      settings[key] = text;
    else
      changes.push(
        `The saved ${METRIC_LABELS[key]} limit (${shorten(value)}) is no longer available and was cleared.`,
      );
  }
  return { settings, changes };
}

export function validateSearchSettings(raw) {
  if (!plainObject(raw))
    return { ok: false, error: "Invalid saved search filters." };
  const keys = Object.keys(raw);
  if (keys.some((key) => !SETTING_KEYS.has(key)))
    return { ok: false, error: "Invalid saved search filters." };
  for (const key of [
    "q",
    "tech",
    "first",
    "free",
    "low",
    "type",
    "age",
    "sort",
  ])
    if (!Object.hasOwn(raw, key))
      return { ok: false, error: "Incomplete saved search filters." };
  if (typeof raw.q !== "string")
    return { ok: false, error: "Invalid search keyword." };
  const q = raw.q.trim();
  if (Array.from(q).length > QUERY_LENGTH)
    return { ok: false, error: "Search keyword is too long." };
  if (!Array.isArray(raw.tech) || raw.tech.length > TECH_LIMIT)
    return { ok: false, error: "Choose up to five technologies." };
  const seen = new Set();
  const tech = [];
  for (const value of raw.tech) {
    if (typeof value !== "string")
      return { ok: false, error: "Invalid technology." };
    const clean = sanitizeTechnology(value);
    if (!clean || clean !== value.trim())
      return { ok: false, error: "Invalid technology." };
    const lower = clean.toLowerCase();
    if (seen.has(lower)) return { ok: false, error: "Duplicate technology." };
    seen.add(lower);
    tech.push(clean);
  }
  for (const key of SEARCH_CHECKS)
    if (typeof raw[key] !== "boolean")
      return { ok: false, error: "Invalid filter setting." };
  for (const key of Object.keys(SEARCH_CHOICES)) {
    const value = raw[key];
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text !== "string" || !SEARCH_CHOICES[key].includes(text))
      return { ok: false, error: `Invalid ${CHOICE_LABELS[key]}.` };
  }
  const settings = {
    q,
    tech,
    first: raw.first,
    free: raw.free,
    low: raw.low,
    type:
      typeof raw.type === "number" ? String(raw.type) : raw.type,
    age: typeof raw.age === "number" ? String(raw.age) : raw.age,
    sort: raw.sort,
    response: "",
    review: "",
    merge: "",
  };
  for (const key of SEARCH_METRICS) {
    if (raw[key] === undefined) continue;
    const text = typeof raw[key] === "number" ? String(raw[key]) : raw[key];
    if (typeof text !== "string" || !SEARCH_METRIC_VALUES.includes(text))
      return { ok: false, error: `Invalid ${METRIC_LABELS[key]} limit.` };
    settings[key] = text;
  }
  return { ok: true, settings };
}

export function normalizeSavedSearches(raw, options = {}) {
  const issues = [];
  if (raw === undefined || raw === null) return { searches: [], issues };
  if (!Array.isArray(raw))
    return {
      searches: [],
      issues: ["Saved searches could not be read and were ignored."],
    };
  const searches = [],
    ids = new Set(),
    names = new Set();
  const max =
    Number.isInteger(options.max) && options.max > 0
      ? Math.min(options.max, MAX_SAVED_SEARCHES)
      : MAX_SAVED_SEARCHES;
  for (let index = 0; index < raw.length; index++) {
    const item = raw[index];
    if (!plainObject(item)) {
      issues.push(`Saved search ${index + 1} was unreadable and was skipped.`);
      continue;
    }
    const nameResult = validateSearchName(item.name);
    if (!nameResult.ok) {
      issues.push(
        `Saved search ${index + 1} was skipped: ${nameResult.error}`,
      );
      continue;
    }
    if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) {
      issues.push(
        `Saved search “${shorten(nameResult.name, 40)}” had an invalid identifier and was skipped.`,
      );
      continue;
    }
    if (ids.has(item.id)) {
      issues.push(
        `Saved search “${shorten(nameResult.name, 40)}” had a duplicate identifier and was skipped.`,
      );
      continue;
    }
    const nameKey = nameResult.name.toLowerCase();
    if (names.has(nameKey)) {
      issues.push(
        `Duplicate saved search name “${shorten(nameResult.name, 40)}” was skipped.`,
      );
      continue;
    }
    if (searches.length >= max) {
      issues.push(`Only ${max} saved searches can be kept.`);
      break;
    }
    const normalized = normalizeSearchSettings(item.settings);
    const createdAt =
      typeof item.createdAt === "string" &&
      Number.isFinite(Date.parse(item.createdAt))
        ? item.createdAt
        : null;
    const updatedAt =
      typeof item.updatedAt === "string" &&
      Number.isFinite(Date.parse(item.updatedAt))
        ? item.updatedAt
        : null;
    ids.add(item.id);
    names.add(nameKey);
    const record = {
      id: item.id,
      name: nameResult.name,
      settings: normalized.settings,
      createdAt,
      updatedAt,
    };
    if (normalized.changes.length) record.notes = normalized.changes;
    searches.push(record);
  }
  return { searches, issues };
}

export function searchSettingsKey(settings) {
  return JSON.stringify(normalizeSearchSettings(settings).settings);
}

export function findSearchByName(searches, name, exceptId = null) {
  const validated = validateSearchName(name);
  if (!validated.ok) return null;
  const key = validated.name.toLowerCase();
  return (
    (Array.isArray(searches) ? searches : []).find(
      (item) =>
        item.id !== exceptId &&
        typeof item.name === "string" &&
        item.name.toLowerCase() === key,
    ) || null
  );
}
