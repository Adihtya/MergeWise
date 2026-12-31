export const discoverMinStars = 2000;

export function discoverEligibility(projects) {
  const swocNames = new Set(projects.map(project => project.repo.toLowerCase()));
  return (repo, stars) => Number.isFinite(stars) && stars >= discoverMinStars &&
    !swocNames.has(repo.toLowerCase());
}

import {searchMatch} from "./relevance.mjs";
// Search a bounded public sample without making a GitHub call per keyword.
const indexedText = new WeakMap();
function searchable(item) {
  if (!indexedText.has(item)) indexedText.set(item,(item.title+" "+item.body).toLowerCase());
  return indexedText.get(item);
}
export function previewItems(pool, p, languages, now = Date.now(), limit = 8, offset = 0) {
  const words = (p.get("q") || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const skills = p.getAll("tech").slice(0,5);
  const type = {Bug:"bug",Feature:"enhancement",Documentation:"documentation"}[p.get("type")];
  const age = Number(p.get("age"));
  const found = [];
  const relevance=new Map();
  for (const item of pool) {
    if (p.has("free") && item.assigned !== 0) continue;
    if (age > 0 && Date.parse(item.date) < now-age*86400000) continue;
    const labels = item.labels.map(l=>l.toLowerCase());
    if (type && !labels.includes(type) || p.has("first") && !labels.includes("good first issue")) continue;
    const text = searchable(item);
    const match=searchMatch(item,p.get("q"));
    if (!match) continue;
    relevance.set(item,match);
    const matches = skills.filter(t=>languages.includes(t) ? item.repo_language===t : text.includes(t.toLowerCase()));
    if (skills.length && !matches.length) continue;
    found.push(item);
  }
  const sort = p.get("sort");
  const field = sort==="Updated"?"updated":"date";
  return found.sort((a,b)=>((words.length && (!sort||sort==="Newest")) ? relevance.get(b).score-relevance.get(a).score : 0) || (sort==="Discussion"?a.comments-b.comments:Date.parse(b[field])-Date.parse(a[field]))).slice(offset,offset+limit).map(item=>({...item,searchReasons:relevance.get(item).reasons,matches:skills.filter(t=>languages.includes(t)?item.repo_language===t:searchable(item).includes(t.toLowerCase()))}));
}
