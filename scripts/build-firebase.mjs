import {
  mkdir,
  copyFile,
  readFile,
  writeFile,
  symlink,
  unlink,
} from "node:fs/promises";
import { resolve } from "node:path";
const target = resolve(".firebase-build/functions");
await mkdir(target, { recursive: true });
await mkdir(target + "/data", {recursive:true});
await copyFile("data/swoc.json", target + "/data/swoc.json");
const modules = [
  "server.mjs",
  "firebase-entry.mjs",
  "insights.mjs",
  "acceptance.mjs",
  "linked.mjs",
  "claims.mjs",
  "github.mjs",
  "detect.mjs",
  "searches.mjs",
  "explanations.mjs",
];
for (const file of modules) await copyFile(file, target + "/" + file);
for (const folder of ["storage", "public"]) {
  await mkdir(target + "/" + folder, { recursive: true });
  const files =
    folder === "storage"
      ? ["index.mjs", "firestore.mjs", "sqlite.mjs"]
      : [
          "index.html",
          "app.js",
          "style.css",
          "highlight.js",
          "config.js",
          "network.mjs",
          "icons.js",
          "markdown.js",
        ];
  for (const file of files)
    await copyFile(folder + "/" + file, target + "/" + folder + "/" + file);
}
const pkg = JSON.parse(await readFile("package.json", "utf8"));
pkg.engines = { node: "22" };
pkg.main = "firebase-entry.mjs";
pkg.scripts = {};
await writeFile(target + "/package.json", JSON.stringify(pkg, null, 2) + "\n");
await copyFile("package-lock.json", target + "/package-lock.json");
if (!process.argv.includes("--emulator")) {
  for (const name of [".env.local", ".secret.local", "node_modules"]) {
    try {
      await unlink(target + "/" + name);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  // Only public runtime parameters enter the deployment package.
  const config = ".env.mergewise-307c7";
  try {
    const content = await readFile(config, "utf8");
    const lines = content.trim().split(/\r?\n/);
    if (lines.some((line) => !/^(GITHUB_CLIENT_ID|APP_URL)=/.test(line)))
      throw new Error("Production parameter file contains an unexpected key.");
    await writeFile(target + "/" + config, lines.join("\n") + "\n", { mode: 0o600 });
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    await unlink(target + "/" + config).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
if (process.argv.includes("--emulator")) {
  await unlink(target + "/.env.mergewise-307c7").catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  for (const file of [".env.local", ".secret.local"])
    await copyFile(file, target + "/" + file);
  try {
    await symlink(resolve("node_modules"), target + "/node_modules", "dir");
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
}
console.log(
  "Prepared allowlisted Firebase Functions sources. Root .env and SQLite files were excluded.",
);
