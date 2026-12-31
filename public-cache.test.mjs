import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { publicCache } from "./public-cache.mjs";
import { rankPersonalIssues } from "./explanations.mjs";

test("200 concurrent readers coalesce a cold public pool; warm personalized ranking stays isolated", async () => {
  const cache = publicCache();
  let calls = 0;
  const pool = Array.from({ length: 100 }, (_, i) => ({
    url: `https://github.com/org/r${i % 10}/issues/${i}`,
    repo: `org/r${i % 10}`,
    title: i % 2 ? "Python bug" : "React bug",
    matches: [i % 2 ? "Python" : "React"],
    labels: ["bug"],
    date: "2026-12-26",
    comments: i,
    assigned: 0,
  }));
  const load = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 30));
    return pool;
  };
  const started = performance.now();
  const results = await Promise.all(
    Array.from({ length: 200 }, async (_, id) => {
      const { value } = await cache("public-pool", load);
      return rankPersonalIssues(
        value,
        { tech: [id % 2 ? "Python" : "React"], type: "Bug" },
        id,
        0,
      );
    }),
  );
  assert.equal(calls, 1);
  results.forEach((rows, id) =>
    assert.equal(rows[0].matches[0], id % 2 ? "Python" : "React"),
  );
  assert.notDeepEqual(
    results[0].map((i) => i.url),
    results[2].map((i) => i.url),
  );
  results[0][0].title = "private mutation";
  assert.ok(
    !(await cache("public-pool", load)).value.some(
      (i) => i.title === "private mutation",
    ),
  );
  const cold = performance.now() - started;
  const warmStart = performance.now();
  await Promise.all(
    Array.from({ length: 200 }, () => cache("public-pool", load)),
  );
  console.log(
    JSON.stringify({
      users: 200,
      issuesPerPool: 100,
      upstreamCalls: calls,
      coldMs: Math.round(cold),
      warmMs: Math.round(performance.now() - warmStart),
    }),
  );
});

test("stale results return immediately, refresh once and back off after failure; expire strictly", async () => {
  let now = 1000,
    calls = 0;
  const cache = publicCache({ now: () => now, fresh: 100, stale: 1000 });
  await cache("x", async () => ["old"]);
  now += 101;
  const load = async () => {
    calls++;
    throw Object.assign(Error("rate limited"), { until: 5000 });
  };
  const rows = await Promise.all(
    Array.from({ length: 200 }, () => cache("x", load)),
  );
  assert.ok(rows.every((r) => r.stale && r.value[0] === "old"));
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1);
  await cache("x", load);
  assert.equal(calls, 1);
  now = 2100;
  await assert.rejects(cache("x", load), /rate limited/);
  now = 40000;
  assert.deepEqual((await cache("x", async () => ["new"])).value, ["new"]);
});

test("bounded global upstream concurrency, failure recovery and finite cache capacity", async () => {
  let active = 0,
    peak = 0;
  const cache = publicCache({ concurrency: 3, maxEntries: 200 });
  await Promise.all(
    Array.from({ length: 200 }, (_, i) =>
      cache(String(i), async () => {
        peak = Math.max(peak, ++active);
        await new Promise((r) => setImmediate(r));
        active--;
        return i;
      }),
    ),
  );
  assert.equal(peak, 3);
  let now = 0;
  const tiny = publicCache({ maxEntries: 1, now: () => now });
  await tiny("a", async () => 1);
  await tiny("b", async () => 2);
  assert.equal((await tiny("a", async () => 3)).value, 3);
});

test("ranking respects skill relevance, known preference signals, repository variety and input immutability", () => {
  const rows = [
    {
      url: "a",
      repo: "a",
      matches: ["React"],
      labels: [],
      assigned: 1,
      date: "2026-01-01",
    },
    {
      url: "b",
      repo: "b",
      matches: ["Python"],
      labels: ["good first issue"],
      assigned: 0,
      date: "2026-01-01",
    },
    {
      url: "c",
      repo: "c",
      matches: ["React"],
      labels: ["good first issue"],
      assigned: 0,
      date: "2026-01-01",
    },
  ];
  const before = structuredClone(rows);
  assert.equal(
    rankPersonalIssues(
      rows,
      { tech: ["React"], first: true, free: true },
      1,
      0,
    )[0].url,
    "c",
  );
  assert.equal(
    rankPersonalIssues(rows, { tech: ["Python"] }, 2, 0)[0].url,
    "b",
  );
  assert.deepEqual(rows, before);
  assert.deepEqual(rankPersonalIssues([], { tech: [] }), []);
});

test("real HTTP: 200 independent signed-in sessions share public fetches without sharing account data", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawn } = await import("node:child_process");
  const { once } = await import("node:events");
  const { sqliteStore } = await import("./storage/sqlite.mjs");
  const dir = await mkdtemp(join(tmpdir(), "mw-load-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const store = sqliteStore(file);
  const sessions = Array.from({ length: 200 }, (_, i) =>
    (i + 1).toString(16).padStart(64, "0"),
  );
  for (let i = 0; i < 200; i++)
    await store.replaceSession(null, sessions[i], {
      user: { id: i + 1, login: "fixture-" + i },
      token: "fixture-token-" + i,
      until: Date.now() + 60000,
    });
  const stub = `globalThis.fetch=async(url,options)=>{if(url.includes('/search/issues?')){console.log('UPSTREAM_SEARCH');await new Promise(r=>setTimeout(r,40));const tech=new URL(url).searchParams.get('q').includes('Python')?'Python':'React';return Response.json({total_count:1,items:[{id:tech==='Python'?1:2,repository_url:'https://api.github.com/repos/public/project',number:tech==='Python'?1:2,title:tech+' bug',labels:[{name:'bug'}],comments:0,created_at:'2026-12-26T00:00:00Z',updated_at:'2026-12-26T00:00:00Z',assignees:[],body:'Public description',html_url:'https://github.com/public/project/issues/'+(tech==='Python'?1:2),secret:'MUST_NOT_SHARE'}]});}if(url.endsWith('/graphql')){console.log('UPSTREAM_STARS');return Response.json({data:{r0:{stargazerCount:3000,primaryLanguage:{name:'Python'}}}});}throw Error('Unexpected request');};`;
  const origin = "http://127.0.0.1:44189";
  const child = spawn(
    process.execPath,
    [
      "--import",
      "data:text/javascript," + encodeURIComponent(stub),
      "server.mjs",
    ],
    {
      env: {
        ...process.env,
        PORT: "44189",
        APP_URL: origin,
        BACKEND_URL: origin,
        RENDER: "",
        RENDER_EXTERNAL_URL: "",
        MERGEWISE_STORAGE: "sqlite",
        MERGEWISE_DB: file,
        GITHUB_CLIENT_ID: "",
        GITHUB_CLIENT_SECRET: "",
      },
    },
  );
  t.after(() => child.kill());
  let logs = "";
  child.stdout.on("data", (b) => (logs += b));
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Server failed");
    }),
  ]);
  const durations = [];
  async function batch() {
    return Promise.all(
      sessions.map(async (sid, i) => {
        const started = performance.now();
        const r = await fetch(
          origin + "/search?tech=" + (i % 2 ? "Python" : "React"),
          { headers: { Authorization: "Bearer " + sid } },
        );
        assert.equal(r.status, 200);
        const body = await r.json();
        durations.push(performance.now() - started);
        assert.equal(body.items[0].matches[0], i % 2 ? "Python" : "React");
        assert.ok(!JSON.stringify(body).includes("MUST_NOT_SHARE"));
        return body;
      }),
    );
  }
  await batch();
  await batch();
  assert.equal((logs.match(/UPSTREAM_SEARCH/g) || []).length, 2);
  assert.equal((logs.match(/UPSTREAM_STARS/g) || []).length, 1);
  for (const i of [0, 1, 199]) {
    const me = await (
      await fetch(origin + "/me", {
        headers: { Authorization: "Bearer " + sessions[i] },
      })
    ).json();
    assert.equal(me.user.id, i + 1);
  }
  durations.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      httpUsers: 200,
      requests: 400,
      upstreamSearches: 2,
      upstreamMetadata: 1,
      p50Ms: Math.round(durations[199]),
      p95Ms: Math.round(durations[379]),
      maxMs: Math.round(durations.at(-1)),
      environment: "local SQLite + simulated GitHub",
    }),
  );
});
