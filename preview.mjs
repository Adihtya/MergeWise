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
  for (const item of pool) {
    if (p.has("free") && item.assigned !== 0) continue;
    if (age > 0 && Date.parse(item.date) < now-age*86400000) continue;
    const labels = item.labels.map(l=>l.toLowerCase());
    if (type && !labels.includes(type) || p.has("first") && !labels.includes("good first issue")) continue;
    const text = searchable(item);
    if (!words.every(w=>text.includes(w))) continue;
    const matches = skills.filter(t=>languages.includes(t) ? item.repo_language===t : text.includes(t.toLowerCase()));
    if (skills.length && !matches.length) continue;
    found.push(item);
  }
  const sort = p.get("sort");
  const field = sort==="Updated"?"updated":"date";
  return found.sort((a,b)=>sort==="Discussion"?a.comments-b.comments:Date.parse(b[field])-Date.parse(a[field])).slice(offset,offset+limit).map(item=>({...item,matches:skills.filter(t=>languages.includes(t)?item.repo_language===t:searchable(item).includes(t.toLowerCase()))}));
}
