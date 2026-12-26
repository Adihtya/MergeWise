import { readFile } from "node:fs/promises";
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const [config, indexes, render, server] = await Promise.all([
  json("firebase.json"),
  json("firestore.indexes.json"),
  readFile("render.yaml", "utf8"),
  readFile("server.mjs", "utf8"),
]);
const failures = [];
if (
  config.functions ||
  config.hosting.rewrites?.some((x) => x.function || x.run)
)
  failures.push("Default Firebase configuration must not deploy paid compute.");
if (indexes.fieldOverrides.some((x) => x.ttl))
  failures.push("TTL deletes require billing and must remain disabled.");
if (
  !/plan: free\b/.test(render) ||
  !/autoDeployTrigger: [\"']?off[\"']?/.test(render)
)
  failures.push(
    "Render must select free compute and disable automatic deployment.",
  );
if (
  !server.includes("createStore") ||
  !server.includes("Access-Control-Allow-Origin")
)
  failures.push("Storage or split-origin integration missing.");
for (const failure of failures) console.error("BLOCKED — " + failure);
process.exitCode = failures.length ? 1 : 0;
if (!failures.length)
  console.log(
    "Free-plan source checks passed. Live hosting, IAM, OAuth and quota verification remain required.",
  );
