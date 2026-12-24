import { RateLimit } from "./github.mjs";
const npm = new Map(
  Object.entries({
    react: "React",
    next: "Next.js",
    vue: "Vue",
    nuxt: "Nuxt",
    "@angular/core": "Angular",
    svelte: "Svelte",
    express: "Express",
    "@nestjs/core": "NestJS",
    tailwindcss: "Tailwind",
    "react-native": "React Native",
    fastify: "Fastify",
    astro: "Astro",
  }),
);
const python = new Map(
  ["Django", "Flask", "FastAPI", "Streamlit", "PyTorch", "TensorFlow"].map(
    (name) => [name === "PyTorch" ? "torch" : name.toLowerCase(), name],
  ),
);

export function frameworks(path, text) {
  if (path.endsWith("package.json")) {
    const pkg = JSON.parse(text);
    return [
      pkg.dependencies,
      pkg.devDependencies,
      pkg.peerDependencies,
      pkg.optionalDependencies,
    ]
      .flatMap((group) => Object.keys(group ?? {}))
      .map((name) => npm.get(name))
      .filter(Boolean);
  }
  return text
    .split(/\r?\n/)
    .map((line) =>
      python.get(
        line
          .trim()
          .match(/^([\w.-]+)(?=\s|$|[<>=!~;\[])/)?.[1]
          .toLowerCase(),
      ),
    )
    .filter(Boolean);
}

async function scan(repo, get) {
  const base = "repos/" + repo.full_name + "/git/";
  const { tree } = await get(base + "trees/HEAD?recursive=1");
  const files = tree
    .filter(
      (f) =>
        f.type === "blob" &&
        f.size <= 128000 &&
        /^(?:[^/]+\/){0,3}(package\.json|requirements\.txt)$/.test(f.path) &&
        !/(^|\/)(node_modules|vendor|dist|build|\.venv|fixtures|examples|\.next)\//.test(
          f.path,
        ),
    )
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)
    .slice(0, 3);
  const found = new Set();
  for (const file of files) {
    try {
      const blob = await get(base + "blobs/" + file.sha);
      for (const name of frameworks(
        file.path,
        Buffer.from(blob.content, "base64").toString(),
      ))
        found.add(name);
    } catch (e) {
      if (e instanceof RateLimit) throw e;
      /* A missing or malformed file should not discard other matches. */
    }
  }
  return found;
}

export async function detect(repos, get) {
  const owned = repos.filter((r) => !r.fork && !r.private);
  const recent = owned.filter((r) => r.size && !r.archived).slice(0, 10);
  const results = [];
  // Limit concurrent GitHub requests and preserve push order for ties.
  for (let i = 0; i < recent.length; i += 4) {
    results.push(
      ...(await Promise.all(
        recent.slice(i, i + 4).map((repo) =>
          scan(repo, get).catch((e) => {
            if (e instanceof RateLimit) throw e;
            return [];
          }),
        ),
      )),
    );
  }
  function rank(names) {
    const counts = new Map();
    for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
    return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  }
  const langs = rank(owned.map((r) => r.language).filter(Boolean));
  const tools = rank(results.flatMap((set) => [...set]));
  return [...new Set([...langs.slice(0, 3), ...tools, ...langs])].slice(0, 5);
}
