import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
const backend = process.env.BACKEND_URL;
const url = new URL(backend);
if (
  url.origin !== backend ||
  (url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      process.argv.includes("--local") &&
      ["127.0.0.1", "localhost"].includes(url.hostname)
    ))
)
  throw Error(
    "BACKEND_URL must be the final HTTPS backend origin (no path or trailing slash).",
  );
const output = ".firebase-build/hosting";
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of [
  "index.html",
  "app.js",
  "style.css",
  "logo.svg",
  "favicon.svg",
  "highlight.js",
  "network.mjs",
])
  await copyFile("public/" + file, output + "/" + file);
for (const file of ["explanations.mjs", "searches.mjs", "activity.mjs"])
  await copyFile(file, output + "/" + file);
await copyFile(
  "public/icons.js",
  output + "/icons.js",
);
await copyFile(
  "node_modules/markdown-it/dist/browser/markdown-it.umd.min.js",
  output + "/markdown.js",
);
await writeFile(
  output + "/config.js",
  `export const backendOrigin = ${JSON.stringify(backend)};\n`,
);
const { readFile: readAsset } = await import("node:fs/promises");
const html = await readAsset(output + "/index.html", "utf8");
await writeFile(output + "/index.html", html.replace("<head>", '<head>\n<link rel="preconnect" href="' + backend + '" crossorigin>'));
// No backend source, credentials, or database enters Hosting.
console.log("Prepared Firebase Spark Hosting assets for separate backend.");
const { readFile } = await import("node:fs/promises");
for (const file of ["firestore.rules", "firestore.indexes.json"])
  await copyFile(file, ".firebase-build/" + file);
const config = JSON.parse(await readFile("firebase.json", "utf8"));
const csp =
  "default-src 'self'; connect-src 'self' " +
  backend +
  "; img-src 'self' https://avatars.githubusercontent.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
config.hosting.headers[0].headers.push({
  key: "Content-Security-Policy",
  value: csp,
});
config.hosting.headers[0].headers.push(
  {key:'X-Frame-Options',value:'DENY'},
  {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
  {key:'Strict-Transport-Security',value:'max-age=31536000'}
);
config.hosting.predeploy = [];
await writeFile(
  ".firebase-build/firebase.spark.json",
  JSON.stringify(
    {
      ...config,
      hosting: { ...config.hosting, public: "hosting" },
      firestore: {
        rules: "firestore.rules",
        indexes: "firestore.indexes.json",
      },
    },
    null,
    2,
  ) + "\n",
);
