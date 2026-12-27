const terms = {
  frontend: [
    "frontend",
    "front-end",
    "react",
    "vue",
    "angular",
    "svelte",
    "css",
    "ui",
    "interface",
  ],
  backend: ["backend", "back-end", "api", "server", "database"],
  documentation: ["documentation", "docs", "readme", "tutorial"],
  docs: ["documentation", "docs", "readme", "tutorial"],
  react: ["react", "reactjs", "react.js"],
  typescript: ["typescript", "ts"],
  javascript: ["javascript", "js"],
  bug: ["bug", "defect", "regression"],
};
const patterns = new Map(),
  texts = new WeakMap();
function contains(text, term) {
  let regex = patterns.get(term);
  if (!regex) {
    if (patterns.size >= 256) patterns.delete(patterns.keys().next().value);
    regex = new RegExp(
      "(^|[^\\p{L}\\p{N}_])" +
        term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
        "(?=$|[^\\p{L}\\p{N}_])",
      "iu",
    );
    patterns.set(term, regex);
  }
  return regex.test(text);
}
export function searchMatch(item, query) {
  const words = String(query || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 15);
  if (!texts.has(item))
    texts.set(
      item,
      [item.title, item.body, ...(item.labels || []), item.repo_language]
        .join(" ")
        .toLowerCase(),
    );
  const text = texts.get(item);
  let score = 0;
  const reasons = [];
  for (const word of words) {
    const match = (terms[word] || [word]).find((term) => contains(text, term));
    if (!match) return null;
    score += contains(item.title || "", word)
      ? 6
      : contains(item.title || "", match)
        ? 4
        : 1;
    reasons.push(
      match === word
        ? "Matches “" + word + "”"
        : "“" + word + "” matches “" + match + "”",
    );
  }
  return { score, reasons: [...new Set(reasons)] };
}
