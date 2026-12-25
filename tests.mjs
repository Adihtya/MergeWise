import { externalAcceptance } from "./acceptance.mjs";
import { detectClaims } from "./claims.mjs";
import { linkedPRs, validIssue } from "./linked.mjs";
import { githubClient, RateLimit } from "./github.mjs";
import { detect, frameworks } from "./detect.mjs";
import {
  skillMatches,
  contributionPreferences,
  availabilityStatus,
  repositoryInsights,
  personalizedSummary,
  shouldShowExplanation,
  quickWins,
} from "./explanations.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
const host = "http://127.0.0.1:44173";
test("MergeWise browser checks", async (t) => {
  const server = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      MERGEWISE_DB: ":memory:",
      PORT: "44173",
      APP_URL: host,
      GITHUB_CLIENT_ID: "",
      GITHUB_CLIENT_SECRET: "",
    },
  });
  t.after(() => server.kill());
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Test server exited before startup");
    }),
  ]);
  const b = await chromium.launch();
  t.after(() => b.close());
  for (const width of [390, 1280])
    await t.test("Discovery and bookmarks " + width, async () => {
      const p = await b.newPage({ viewport: { width, height: 850 } });
      p.setDefaultTimeout(4000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      let params,
        fail = false,
        empty = false;
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) => {
        params = new URL(r.request().url()).searchParams;
        const number = +params.get("page");
        return r.fulfill({
          status: fail ? 502 : 200,
          json: fail
            ? { error: "Rate limited" }
            : {
                more: number === 1,
                items: empty
                  ? []
                  : [
                      {
                        title: "Fix sidebar " + number,
                        repo: "org/project",
                        number,
                        labels: ["bug"],
                        matches: [],
                        date: new Date().toISOString(),
                        comments: 0,
                        url: "https://github.com/org/project/issues/" + number,
                        body: "### Difference\n\n```julia\n  x = 3\n```\n\n|A|B|\n|---|---|\n|1|2|\n\n<script>unsafe</script>",
                      },
                    ],
              },
        });
      });
      await p.goto(host);
      await p.waitForSelector("article");
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      await p.click("#more");
      await p.waitForSelector("article:nth-child(2)");
      await p.click(".title");
      assert.match(await p.innerText("dialog"), /<script>/);
      assert.equal(await p.innerText(".markdown h3"), "Difference");
      assert.equal(await p.locator(".markdown table").count(), 1);
      assert.equal(await p.locator(".markdown script").count(), 0);
      assert.equal(await p.textContent("pre code"), "  x = 3\n");
      await p.click("#close");
      await p.click("[data-action=save]");
      await p.reload();
      await p.click("#saved");
      await p.waitForSelector("article");
      assert.equal(await p.innerText("#count"), "1");
      await p.click("[data-action=save]");
      assert.equal(await p.innerText("#count"), "0");
      await p.click("#discover");
      if (width < 760) await p.click("#filters");
      await p.click("#chips button");
      await p.selectOption("#type", "Bug");
      await p.fill("#query", "docs");
      await p.click("#search button");
      await p.waitForSelector("article");
      assert.equal(params.get("tech"), "JavaScript");
      assert.equal(params.get("type"), "Bug");
      assert.equal(params.get("q"), "docs");
      await p.click("#theme");
      await p.reload();
      await p.waitForSelector("body.night");
      assert.equal(await p.inputValue("#query"), "docs");
      fail = true;
      await p.click("#search button");
      await p.waitForSelector("#retry");
      fail = false;
      empty = true;
      await p.click("#retry");
      await p.getByText(/No matches/).waitFor();
      await p.click("#login");
      await p.getByText(/needs setup/).waitFor();
      assert.equal(await p.isVisible("#forYou"), false);
      assert.deepEqual(errors, []);
      await p.close();
    });
  for (const width of [390, 1280])
    await t.test("Developer profile " + width, async () => {
      const p = await b.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(4000);
      let data = {
        tech: ["Go"],
        saved: [{ url: "https://github.com/example/test/issues/1" }],
        prefs: { type: "All types", age: "0", sort: "Newest", q: "demo" },
      };
      let fail = false,
        search;
      await p.route("**/me", (r) =>
        r.fulfill({
          json: { user: { login: "example", id: 55 }, profile: data },
        }),
      );
      await p.route("**/detect", (r) =>
        r.fulfill({ json: ["React", "Go", "Rust", "Python", "Django"] }),
      );
      await p.route("**/profile", (r) => {
        if (fail) return r.fulfill({ status: 502, json: { error: "Offline" } });
        const change = r.request().postDataJSON();
        if (change.action === "bookmark") data.saved = [change.issue];
        else
          Object.assign(
            data,
            { tech: change.tech, prefs: change.prefs },
            change.developer ? { developer: change.developer } : {},
          );
        return r.fulfill({ json: { saved: data.saved } });
      });
      await p.route("**/search?*", (r) => {
        search = new URL(r.request().url()).searchParams;
        return r.fulfill({ json: { items: [] } });
      });
      await p.goto(host);
      await p.getByText(/No matches/).waitFor();
      await p.click("#login");
      await p.click("#skills button");
      await p.click("#cancelEdit");
      assert.deepEqual(data.tech, ["Go"]);
      await p.click("#login");
      const suggest = (name) =>
        p
          .locator("#suggestions")
          .getByRole("button", { name, exact: true })
          .click();
      await suggest("Go");
      await suggest("React");
      const add = async (name) => {
        await p.fill("#skill", name);
        await p.press("#skill", "Enter");
      };
      await add("react");
      await p.getByText("Already selected.").waitFor();
      await add("FastAPI");
      for (const name of ["Rust", "Python", "Django", "Go"])
        await suggest(name);
      await p.getByText(/Remove a skill before/).waitFor();
      await p.check("#edit-first");
      await p.check("#edit-free");
      await p.check("#edit-low");
      await p.selectOption("#edit-type", "Bug");
      await p.selectOption("#edit-age", "7");
      await p.selectOption("#edit-sort", "Updated");
      assert.ok(
        await p
          .locator("dialog")
          .evaluate((d) => d.scrollWidth <= d.clientWidth),
      );
      fail = true;
      await p.click("#saveEdit");
      await p.getByText(/Could not save profile/).waitFor();
      assert.deepEqual(data.tech, ["Go"]);
      fail = false;
      await Promise.all([
        p.waitForRequest("**/search?*"),
        p.click("#saveEdit"),
      ]);
      await p.getByText(/No matches/).waitFor();
      assert.deepEqual(data.developer, {
        tech: ["React", "FastAPI", "Rust", "Python", "Django"],
        first: true,
        free: true,
        low: true,
        type: "Bug",
        age: "7",
        sort: "Updated",
      });
      assert.deepEqual(search.getAll("tech"), data.developer.tech);
      assert.equal(search.get("q"), "demo");
      assert.equal(search.get("type"), "Bug");
      assert.equal(data.saved.length, 1);
      await p.reload();
      await p.getByText(/No matches/).waitFor();
      if (width === 390) await p.click("#filters");
      await p.click("#reset");
      assert.equal(await p.locator("#chips .on").count(), 0);
      await p.click("#useProfile");
      assert.equal(await p.locator("#chips .on").count(), 5);
      assert.equal(await p.inputValue("#age"), "7");
      await p.close();
    });
  for (const width of [390, 1280])
    await t.test("For You " + width, async () => {
      const p = await b.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(4000);
      let data = {
        tech: ["Go"],
        saved: [],
        prefs: { type: "All types", age: "0", sort: "Newest", q: "docs" },
        developer: {
          tech: ["Python", "Django"],
          type: "Bug",
          age: "7",
          sort: "Discussion",
          first: true,
          free: true,
        },
      };
      let query;
      await p.route("**/me", (r) =>
        r.fulfill({
          json: { user: { login: "example", id: 56 }, profile: data },
        }),
      );
      await p.route("**/profile", (r) => {
        const change = r.request().postDataJSON();
        if (change.action === "bookmark") data.saved = [change.issue];
        else
          Object.assign(
            data,
            { tech: change.tech, prefs: change.prefs },
            change.developer ? { developer: change.developer } : {},
          );
        return r.fulfill({ json: { saved: data.saved } });
      });
      await p.route("**/detect", (r) => r.fulfill({ json: ["Django"] }));
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) => {
        query = new URL(r.request().url()).searchParams;
        const issue = (number, ...matches) => ({
          repo: "org/project",
          title: "Issue " + number,
          number,
          matches,
          labels: ["bug"],
          date: new Date().toISOString(),
          comments: 0,
          url: "https://github.com/org/project/issues/" + number,
        });
        const more = query.get("page") === "1";
        return r.fulfill({
          json: {
            more,
            items: query.has("q")
              ? []
              : more
                ? [
                    issue(1, "Python"),
                    issue(2, "Python", "Django"),
                    issue(3, "Django"),
                  ]
                : [issue(1, "Django"), issue(4, "Python")],
          },
        });
      });
      await p.goto(host);
      await p.getByText(/No matches/).waitFor();
      await p.click("#forYou");
      await p.waitForSelector(".reason");
      assert.deepEqual(query.getAll("tech"), ["Python", "Django"]);
      assert.equal(query.has("q"), false);
      for (const [k, v] of Object.entries({
        type: "Bug",
        age: "7",
        sort: "Discussion",
        first: "1",
        free: "1",
      }))
        assert.equal(query.get(k), v);
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      assert.deepEqual(await p.locator(".title").allTextContents(), [
        "Issue 2",
        "Issue 1",
        "Issue 3",
      ]);
      await p.click("#more");
      await p.getByText("Issue 4", { exact: true }).waitFor();
      assert.equal(await p.locator("article").count(), 4);
      assert.match(
        await p.locator(".reason").nth(1).innerText(),
        /Python · Django/,
      );
      await p.locator('[data-action="save"]').first().click();
      await p.locator("#count").getByText("1").waitFor();
      await p.click("#saved");
      await p.getByText("Issue 2", { exact: true }).waitFor();
      await p.click("#discover");
      await p.getByText(/No matches/).waitFor();
      assert.equal(query.get("q"), "docs");
      assert.deepEqual(query.getAll("tech"), ["Go"]);
      assert.equal(data.developer.type, "Bug");
      await p.click("#forYou");
      await p.click("#editFeed");
      await p.uncheck("#edit-free");
      await Promise.all([
        p.waitForResponse("**/search?*"),
        p.click("#saveEdit"),
      ]);
      await p.waitForSelector(".reason");
      assert.equal(query.has("free"), false);
      assert.equal(await p.innerText("#heading"), "For You");
      await p.close();
    });
  await t.test(
    "partial results stay visible until retry succeeds",
    async () => {
      const p = await b.newPage();
      p.setDefaultTimeout(4000);
      let calls = 0;
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) =>
        r.fulfill({
          json: {
            retryAt: ++calls === 1 ? Date.now() + 1500 : undefined,
            items: [
              {
                title: "Result " + calls,
                repo: "org/test",
                number: 1,
                url: "https://github.com/org/test/issues/1",
                matches: [],
                labels: [],
                date: new Date().toISOString(),
                comments: 0,
              },
            ],
          },
        }),
      );
      await p.goto(host);
      await p.getByText("Result 1").waitFor();
      assert.ok(await p.isDisabled("#retrySearch"));
      await p.click("#retrySearch");
      await p.getByText("Result 2").waitFor();
      assert.ok(await p.isHidden("#searchLimit"));
      await p.close();
    },
  );
  await t.test(
    "linked PRs distinguish drafts, no links and unavailable checks",
    async () => {
      const p = await b.newPage({ viewport: { width: 390, height: 800 } });
      p.setDefaultTimeout(4000);
      await p.route("**/me", (r) =>
        r.fulfill({
          json: {
            user: { login: "demo", id: 15 },
            profile: {
              prefs: { q: "", type: "All types", age: "0", sort: "Newest" },
              saved: [],
              tech: [],
            },
          },
        }),
      );
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) =>
        r.fulfill({
          json: {
            items: [1, 2, 3].map((number) => ({
              number,
              repo: "org/demo",
              url: "https://github.com/org/demo/issues/" + number,
              title: "Example " + number,
              labels: [],
              matches: [],
              date: new Date().toISOString(),
              comments: 0,
            })),
          },
        }),
      );
      await p.route("**/linked", (r) => {
        assert.deepEqual(r.request().postDataJSON(), [
          "org/demo#1",
          "org/demo#2",
          "org/demo#3",
        ]);
        return r.fulfill({
          json: [
            {
              count: 1,
              pulls: [
                {
                  number: 7,
                  title: "Fix <button>",
                  url: "https://github.com/org/demo/pull/7",
                  isDraft: true,
                },
              ],
            },
            {
              count: 0,
              pulls: [],
              claims: [
                {
                  author: "alex",
                  active: true,
                  url: "https://github.com/org/demo/issues/2#issuecomment-99",
                  createdAt: new Date().toISOString(),
                },
              ],
            },
            null,
          ],
        });
      });
      await p.goto(host);
      await p.getByText("No open linked PRs").waitFor();
      await p.getByText("Linked PRs unavailable").waitFor();
      await p.click(".hasPull");
      assert.equal(
        await p.innerText(".pullDetail a"),
        "#7 · Draft · Fix <button>",
      );
      assert.equal(
        await p.getAttribute(".pullDetail a", "href"),
        "https://github.com/org/demo/pull/7",
      );
      assert.equal(await p.locator(".pullDetail button").count(), 0);
      await p.getByText("Comment check unavailable").waitFor();
      await p.click("#close");
      await p.getByRole("button", { name: /Possible claim/ }).click();
      assert.match(
        await p.innerText(".claimEvidence"),
        /@alex · Indicated work/,
      );
      assert.equal(
        await p.getAttribute(".claimEvidence a", "href"),
        "https://github.com/org/demo/issues/2#issuecomment-99",
      );
      assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
      await p.close();
    },
  );
  for (const width of [390, 1280])
    await t.test("Low competition " + width, async () => {
      const p = await b.newPage({ viewport: { width, height: 820 } });
      p.setDefaultTimeout(5000);
      const issue = (number) => ({
        number,
        repo: "org/demo",
        assigned: number === 1 ? 1 : 0,
        title: "Candidate " + number,
        url: "https://github.com/org/demo/issues/" + number,
        labels: [],
        matches: [],
        comments: 2,
        date: new Date().toISOString(),
      });
      const data = {
        tech: [],
        prefs: { type: "All types", age: "0", sort: "Newest", q: "", low: "1" },
        saved: [issue(1)],
        developer: {
          tech: [],
          first: false,
          free: false,
          low: true,
          type: "All types",
          age: "0",
          sort: "Newest",
        },
      };
      let query,
        retry = false,
        release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      await p.route("**/me", (r) =>
        r.fulfill({ json: { user: { login: "demo", id: 66 }, profile: data } }),
      );
      await p.route("**/profile", (r) => {
        const c = r.request().postDataJSON();
        if (c.action === "search") data.prefs = c.prefs;
        return r.fulfill({ json: {} });
      });
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) => {
        query = new URL(r.request().url()).searchParams;
        const more = query.get("page") === "1";
        return r.fulfill({
          json: {
            items: (more ? [1, 2, 3, 4, 5, 6, 7] : [8]).map(issue),
            more,
          },
        });
      });
      await p.route("**/linked", async (r) => {
        await gate;
        const clear = { count: 0, pulls: [], claims: [] };
        await r.fulfill({
          json: r
            .request()
            .postDataJSON()
            .map((ref) => {
              if (ref.endsWith("#2")) return { ...clear, count: 1 };
              if (ref.endsWith("#3") || ref.endsWith("#4"))
                return { ...clear, claims: [{ active: ref.endsWith("#3") }] };
              if (ref.endsWith("#5") && !retry) return null;
              if (ref.endsWith("#6")) return { count: 0, pulls: [] };
              return clear;
            }),
        });
      });
      await p.goto(host);
      await p.getByText(/6 pending/).waitFor();
      assert.equal(await p.locator("article").count(), 0);
      assert.equal(query.get("free"), "1");
      release();
      await p
        .getByText(/1 of 7 shown.*4 with competition signals.*2 unchecked/)
        .waitFor();
      assert.deepEqual(await p.locator(".title").allTextContents(), [
        "Candidate 7",
      ]);
      await p.click(".title");
      assert.equal(await p.innerText("#issueTitle"), "Candidate 7");
      await p.click("#close");
      retry = true;
      await p.click("#retryChecks");
      await p.getByText(/2 of 7 shown/).waitFor();
      await p.click("#more");
      await p.getByText(/3 of 8 shown/).waitFor();
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      await p.click("#saved");
      await p.getByText("Candidate 1").waitFor();
      assert.ok(await p.isHidden("#competition"));
      await p.click("#discover");
      if (width === 390) await p.click("#filters");
      await p.uncheck("#low");
      await p.getByText("Candidate 3").waitFor();
      assert.equal(query.has("free"), false);
      await p.click("#forYou");
      await p.getByText(/2 of 7 shown/).waitFor();
      assert.equal(query.get("free"), "1");
      await p.close();
    });
  for (const width of [390, 1280])
    await t.test("Historical medians " + width, async () => {
      const p = await b.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(5000);
      const prefs = {
        type: "All types",
        age: "0",
        sort: "Newest",
        q: "",
        response: "24",
        review: "72",
        merge: "168",
      };
      const data = {
        prefs,
        tech: [],
        saved: [],
        developer: { ...prefs, tech: [] },
      };
      await p.route("**/me", (r) =>
        r.fulfill({ json: { user: { id: 88, login: "test" }, profile: data } }),
      );
      await p.route("**/profile", (r) => r.fulfill({ json: {} }));
      await p.route("**/linked", (r) => r.fulfill({ json: [] }));
      await p.route("https://avatars.githubusercontent.com/**", (r) =>
        r.abort(),
      );
      await p.route("**/search?*", (r) =>
        r.fulfill({
          json: {
            items: [1, 2, 3, 4, 5, 6, 6].map((n, i) => ({
              repo: "org/r" + n,
              title: "Issue " + i,
              number: i + 1,
              url: "https://github.com/org/r" + n + "/issues/" + (i + 1),
              date: new Date().toISOString(),
              matches: [],
              labels: [],
              comments: 0,
            })),
          },
        }),
      );
      let calls = 0;
      await p.route("**/insights?*", (r) => {
        calls++;
        const repo = new URL(r.request().url()).searchParams.get("repo");
        return r.fulfill({
          json: {
            response: {
              n: repo === "org/r5" ? 2 : 3,
              h: repo === "org/r2" ? 25 : 24,
            },
            review: { n: 4, h: repo === "org/r3" ? 73 : 72 },
            merge: { n: 4, h: repo === "org/r4" ? 169 : 168 },
          },
        });
      });
      await p.goto(host);
      await p
        .getByText(
          /5 of 6 repositories checked.*1 matched.*3 over limit.*1 insufficient/,
        )
        .waitFor();
      assert.deepEqual(await p.locator(".title").allTextContents(), [
        "Issue 0",
      ]);
      await p.click("#nextRepos");
      await p.getByText(/6 of 6 repositories checked/).waitFor();
      assert.equal(await p.locator("article").count(), 3);
      assert.equal(calls, 6);
      await p.click("#forYou");
      await p.getByText(/5 of 6 repositories checked/).waitFor();
      assert.equal(await p.locator("article").count(), 1);
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      await p.close();
    });
  await t.test("Quick Wins navigation and rendered explanations",async()=>{
    const p=await b.newPage();p.setDefaultTimeout(5000);
    const profile={tech:["Python"],saved:[],prefs:{q:"",type:"All types",age:"0",sort:"Newest"},developer:{tech:["Python"],first:true,free:true,type:"All types",age:"0",sort:"Newest"}};
    await p.route("**/me",r=>r.fulfill({json:{user:{id:9,login:"demo"},profile}}));
    await p.route("**/profile",r=>r.fulfill({json:{}}));
    await p.route("**/linked",r=>r.fulfill({json:[{count:0,pulls:[],claims:[]}]}));
    await p.route("**/insights?*",r=>r.fulfill({json:{response:{n:0},review:{n:0},merge:{n:3,h:24},external:{total:0}}}));
    await p.route("**/search?*",r=>r.fulfill({json:{items:[{repo:"org/repo",repo_language:"Python",number:1,title:"Fix Python",url:"https://github.com/org/repo/issues/1",labels:["good first issue"],matches:["Python"],assigned:0,date:new Date().toISOString(),comments:0}]} }));
    await p.goto(host);
    await p.click("#forYou");
    await p.getByRole("button",{name:"Why this issue?"}).click();
    await p.getByText("Python is the repository's primary language",{exact:true}).waitFor();
    await p.getByText("PR merge time: 24 hours",{exact:true}).waitFor();
    await p.click("#close");
    await p.click("#quickWins");
    await p.getByRole("heading",{name:"Quick Wins"}).waitFor();
    assert.equal(await p.isChecked("#low"),true);
    await p.getByText(/1 of 1 shown/).waitFor();
    await p.click("#quickWinsBtn");
    assert.equal(await p.isChecked("#first"),true);
    await p.close();
  });
  await t.test(
    "simulated account detection, profile sync and sign out",
    async () => {
      const p = await b.newPage();
      p.setDefaultTimeout(5000);
      let data = { saved: [] },
        logged = true;
      await p.route("**/me", (r) =>
        r.fulfill({
          json: logged ? { user: { login: "example", id: 42 } } : {},
        }),
      );
      await p.route("**/detect", (r) =>
        r.fulfill({ json: ["Python", "Django"] }),
      );
      await p.route("**/profile", (r) => {
        const change = r.request().postDataJSON();
        if (change.action === "bookmark") data.saved = [change.issue];
        else
          Object.assign(
            data,
            { tech: change.tech, prefs: change.prefs },
            change.developer ? { developer: change.developer } : {},
          );
        return r.fulfill({ json: { saved: data.saved } });
      });
      await p.route("**/search?*", (r) => r.fulfill({ json: { items: [] } }));
      await p.route("**/logout", (r) => {
        logged = false;
        return r.fulfill({ json: {} });
      });
      await p.goto(host);
      await p.getByText(/No matches/).waitFor();
      assert.equal(await p.locator("#chips .on").count(), 2);
      await p.click("#forYou");
      await p.getByText("Set up profile").waitFor();
      await p.click("#editFeed");
      await p.click("#out");
      await p.getByText("Sign in with GitHub").waitFor();
      assert.deepEqual(data.tech, ["Python", "Django"]);
    },
  );
});

test("GitHub login, state validation, session and logout", async (t) => {
  const origin = "http://127.0.0.1:44174";
  // Stub only the child server's outbound GitHub requests.
  const stub = `
    globalThis.fetch = async (url, options) => {
      if (url === "https://github.com/login/oauth/access_token" &&
          options.method === "POST" &&
          options.body.get("client_id") === "test-client" &&
          options.body.get("client_secret") === "test-secret" &&
          options.body.get("redirect_uri") === process.env.APP_URL + "/callback" &&
          options.body.get("code") === "valid")
        return Response.json({access_token:"fake-token"});
      if (url === "https://api.github.com/user" &&
          options.headers.Authorization === "Bearer fake-token")
        return Response.json({login:"demo", id: -1});
      if (url === "https://api.github.com/users/demo/repos?sort=pushed&per_page=100")
        return Response.json([{full_name:"demo/web",size:1,language:"TypeScript"}]);
      if (url === "https://api.github.com/users/demo/repos?sort=pushed&per_page=100&stars:>=1000")
        return Response.json([{full_name:"demo/web",size:1,language:"TypeScript"}]);
      if (url === "https://api.github.com/repos/demo/web/git/trees/HEAD?recursive=1")
        return Response.json({tree:[{type:"blob",path:"web/package.json",size:80,sha:"abc"}]});
      if (url === "https://api.github.com/repos/demo/web/git/blobs/abc")
        return Response.json({content:Buffer.from(JSON.stringify({dependencies:{react:"19"}})).toString("base64")});
      if(url.startsWith("https://api.github.com/search/issues?") && new URL(url).searchParams.get("q").includes("starfixture")){
        return Response.json({total_count:3,items:[999,1000,0].map((n,i)=>({id:i,repository_url:"https://api.github.com/repos/org/r"+i,number:i+1,title:"x",labels:[],assignees:[],created_at:"2026-01-01",updated_at:"2026-01-01",html_url:"https://github.com/org/r"+i+"/issues/"+(i+1)}))});
      }
      if(url==="https://api.github.com/graphql" && JSON.parse(options.body).query.includes("stargazerCount"))
        return Response.json({data:{r0:{stargazerCount:999},r1:{stargazerCount:1000},r2:null}});
      if(url.startsWith("https://api.github.com/search/issues?")){
        if(new URL(url).searchParams.get("q").includes("Python"))
          return Response.json({items:[],total_count:0});
        return Response.json({message:"secondary rate limit"},{status:429,headers:{"retry-after":"90"}});
      }
      if(url==="https://api.github.com/graphql" && options.method==="POST" && options.headers.Authorization==="Bearer fake-token" && JSON.parse(options.body).query.includes("includeClosedPrs:false"))
        return Response.json({data:{r0:{issue:{closedByPullRequestsReferences:{totalCount:0,nodes:[]}}}}});
      throw Error("Unexpected GitHub request");
    };
  `;
  const server = spawn(
    process.execPath,
    [
      "--import",
      "data:text/javascript," + encodeURIComponent(stub),
      "server.mjs",
    ],
    {
      env: {
        ...process.env,
        MERGEWISE_DB: ":memory:",
        PORT: "44174",
        APP_URL: origin,
        GITHUB_CLIENT_ID: "test-client",
        GITHUB_CLIENT_SECRET: "test-secret",
      },
    },
  );
  t.after(() => server.kill());
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Test server exited before startup");
    }),
  ]);
  const get = (path, cookie = "") =>
    fetch(origin + path, {
      redirect: "manual",
      headers: { cookie },
    });
  const cookie = (response) => response.headers.get("set-cookie").split(";")[0];
  const start = await get("/login");
  const auth = new URL(start.headers.get("location"));
  assert.equal(
    auth.origin + auth.pathname,
    "https://github.com/login/oauth/authorize",
  );
  assert.equal(auth.searchParams.get("client_id"), "test-client");
  assert.equal(auth.searchParams.get("redirect_uri"), origin + "/callback");
  assert.equal(auth.searchParams.has("scope"), false);
  const state = auth.searchParams.get("state");
  assert.ok(state);
  const pending = cookie(start);
  const callback = "/callback?code=valid&state=" + state;
  for (const [path, sid] of [
    [callback, ""],
    [callback + "bad", pending],
    ["/callback?error=access_denied&state=" + state, pending],
  ]) {
    assert.equal((await get(path, sid)).headers.get("location"), "/?failed");
  }
  const signed = await get(callback, pending);
  assert.equal(signed.headers.get("location"), "/");
  const active = cookie(signed);
  assert.notEqual(active, pending);
  assert.equal(
    (await get(callback, pending)).headers.get("location"),
    "/?failed",
  );
  assert.deepEqual(await (await get("/detect", active)).json(), [
    "TypeScript",
    "React",
  ]);
  await t.test(
    "discovery checks the star boundary and reports unknown repositories",
    async () => {
      const result = await (await get("/search?q=starfixture", active)).json();
      assert.deepEqual(
        result.items.map((i) => i.repo),
        ["org/r1"],
      );
      assert.equal(result.partial, true);
    },
  );
  await t.test(
    "partial search, cached responses and HTTP retry headers",
    async () => {
      const partial = await (await get("/search?tech=Python&tech=Go")).json();
      assert.ok(partial.retryAt > Date.now());
      const blocked = await get("/search?tech=Rust");
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      assert.equal((await blocked.json()).retryAt, partial.retryAt);
      assert.equal((await get("/search?tech=Python")).status, 200);
    },
  );
  await t.test(
    "PR checks require authentication and bounded issue references",
    async () => {
      const check = (refs, cookie = active) =>
        fetch(origin + "/linked", {
          method: "POST",
          headers: { cookie, origin },
          body: JSON.stringify(refs),
        });
      assert.equal((await check(["org/demo#1"], "")).status, 401);
      assert.equal((await check(["org/demo#0"])).status, 400);
      assert.equal((await check(Array(41).fill("org/demo#1"))).status, 400);
      assert.deepEqual(await (await check(["org/demo#1"])).json(), [
        { count: 0, pulls: [] },
      ]);
    },
  );
  const me = async () => (await get("/me", active)).json();
  assert.deepEqual((await me()).user, { login: "demo", id: -1 });
  await t.test(
    "two isolated browser sessions merge bookmarks and reject stale profile edits",
    async (t) => {
      const browser = await chromium.launch();
      t.after(() => browser.close());
      async function session() {
        const page = await browser.newPage();
        page.setDefaultTimeout(5000);
        await page.route("https://avatars.githubusercontent.com/**", (r) =>
          r.abort(),
        );
        await page.route("**/search?*", (r) =>
          r.fulfill({
            json: {
              items: [1, 2].map((number) => ({
                number,
                repo: "test/repo",
                url: "https://github.com/test/repo/issues/" + number,
                title: "Sync " + number,
                date: new Date().toISOString(),
                labels: [],
                matches: [],
                comments: 0,
              })),
            },
          }),
        );
        const login = await page.request.get(origin + "/login", {
          maxRedirects: 0,
        });
        const state = new URL(login.headers().location).searchParams.get(
          "state",
        );
        await page.goto(origin + "/callback?code=valid&state=" + state);
        await page.waitForSelector("article");
        return page;
      }
      const a = await session(),
        b = await session();
      const toggle = async (p, i) => {
        await Promise.all([
          p.waitForResponse("**/profile"),
          p.locator('[data-action="save"]').nth(i).click(),
        ]);
      };
      const refresh = async (p) => {
        await Promise.all([
          p.waitForResponse("**/me"),
          p.evaluate(() => window.dispatchEvent(new Event("focus"))),
        ]);
      };
      await toggle(a, 0);
      await toggle(b, 1);
      await a.click("#login");
      await b.click("#login");
      await a.selectOption("#edit-type", "Bug");
      await a.click("#saveEdit");
      await a.waitForSelector("dialog", { state: "hidden" });
      await b.selectOption("#edit-type", "Feature");
      await b.click("#saveEdit");
      await b.getByText(/changed elsewhere/).waitFor();
      await b.click("#cancelEdit");
      await refresh(b);
      await b.click("#login");
      assert.equal(await b.inputValue("#edit-type"), "Bug");
      await b.click("#cancelEdit");
      await b.click("#saved");
      assert.equal(await b.locator("article").count(), 2);
      await toggle(b, 0);
      await a.fill("#query", "new search");
      await Promise.all([
        a.waitForResponse("**/profile"),
        a.click("#search button"),
      ]);
      await refresh(a);
      await a.getByText("1", { exact: true }).first().waitFor();
      await a.reload();
      await a.click("#saved");
      await a.getByText("Sync 1", { exact: true }).waitFor();
      assert.equal(await a.locator("article").count(), 1);
      assert.equal((await me()).profile.developer.type, "Bug");
    },
  );
  assert.equal(
    (
      await fetch(origin + "/logout", {
        method: "POST",
        headers: { origin, cookie: active },
      })
    ).status,
    200,
  );
  assert.equal((await me()).user, undefined);
});

test("frameworks use declared dependencies, not comments, scripts or lookalikes", () => {
  assert.deepEqual(
    frameworks(
      "requirements.txt",
      "# Django\nDjango>=4\nfastapi[standard]==1\nflask-admin\nFlask ~= 3\n-r other.txt",
    ),
    ["Django", "FastAPI", "Flask"],
  );
  assert.deepEqual(
    frameworks(
      "package.json",
      JSON.stringify({
        scripts: { next: "next" },
        dependencies: { express: "*", reactive: "*" },
        devDependencies: { tailwindcss: "*" },
      }),
    ),
    ["Express", "Tailwind"],
  );
});

test("detection bounds scans, skips forks and private repos, and counts each project once", async () => {
  const repos = Array.from({ length: 12 }, (_, i) => ({
    full_name: "demo/" + i,
    size: 1,
    language: ["Python", "JavaScript", "Go", "CSS"][i % 4],
  }));
  const scans = [];
  const result = await detect(
    [
      { fork: true, size: 1, language: "Rust" },
      { private: true, size: 1 },
      ...repos,
    ],
    async (path) => {
      if (path.includes("/trees/")) {
        const n = Number(path.split("/")[2]);
        scans.push(n);
        if (n > 2) throw Error("unavailable");
        return {
          tree: [
            "package.json",
            "app/package.json",
            "node_modules/test/package.json",
            "bad/package.json",
          ].map((file, i) => ({
            type: "blob",
            size: 32,
            path: file,
            sha: String(i),
          })),
        };
      }
      const dep = path.includes("/0/") ? "vue" : "react";
      const text = path.endsWith("/3")
        ? "{"
        : JSON.stringify({ dependencies: { [dep]: "*" } });
      return { content: Buffer.from(text).toString("base64") };
    },
  );
  assert.deepEqual(
    scans,
    Array.from({ length: 10 }, (_, i) => i),
  );
  assert.deepEqual(result, ["Python", "JavaScript", "Go", "React", "Vue"]);
});

test("primary limits stop queued searches, isolate users and reset on time", async () => {
  let now = 100000,
    calls = 0;
  const get = githubClient(
    async () =>
      Response.json(
        { n: ++calls },
        {
          headers:
            calls === 1
              ? { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "110" }
              : {},
        },
      ),
    () => now,
  );
  const search = () => get("search/issues", {});
  const [first, second] = await Promise.allSettled([search(), search()]);
  assert.equal(first.value.n, 1);
  assert.equal(second.reason.until, 111000);
  assert.equal((await get("repos/org/project", {})).n, 2);
  assert.equal((await get("search/issues", { user: { id: 1 } })).n, 3);
  now = 111001;
  assert.equal((await search()).n, 4);
});
test("secondary limits back off and ordinary permission errors do not throttle", async () => {
  let now = 100000;
  const responses = [
    Response.json({ message: "Forbidden" }, { status: 403 }),
    Response.json({ message: "secondary rate limit" }, { status: 403 }),
    Response.json({}, { status: 429 }),
    Response.json({ ok: true }),
  ];
  const get = githubClient(
    async () => responses.shift(),
    () => now,
  );
  await assert.rejects(get("repos/test", {}), /denied access/);
  await assert.rejects(get("repos/test", {}), { until: 160000 });
  await assert.rejects(get("search/issues", {}), { until: 160000 });
  now = 160001;
  await assert.rejects(get("search/issues", {}), { until: 280001 });
  now = 280002;
  assert.ok((await get("repos/test", {})).ok);
});
test("detection propagates throttling instead of caching a partial stack", async () => {
  await assert.rejects(
    detect([{ size: 1, full_name: "test/repo" }], async () => {
      throw new RateLimit(1000);
    }),
    RateLimit,
  );
});

test("PR batches preserve partial errors without marking unchecked issues clear", async () => {
  assert.equal(validIssue("org/name#1}"), false);
  const pr = {
    state: "OPEN",
    url: "https://github.com/org/repo/pull/7",
    number: 7,
    title: "Fix",
    isDraft: true,
  };
  const entry = (nodes) => ({
    issue: {
      closedByPullRequestsReferences: { totalCount: nodes.length, nodes },
    },
  });
  const result = await linkedPRs(
    [1, 2, 3, 4].map((i) => "org/repo#" + i),
    async () => ({
      data: {
        r0: entry([pr]),
        r1: entry([]),
        r2: entry([]),
        r3: entry([{ ...pr, url: "https://example.org" }]),
      },
      errors: [{ path: ["r2", "issue"] }],
    }),
  );
  assert.deepEqual(result, [
    { count: 1, pulls: [pr] },
    { count: 0, pulls: [] },
    null,
    null,
  ]);
});
test("GraphQL quota errors on HTTP 200 leave REST searches available", async () => {
  const get = githubClient(async (url) =>
    Response.json(
      url.endsWith("graphql")
        ? { errors: [{ type: "RATE_LIMITED" }] }
        : { ok: true },
    ),
  );
  await assert.rejects(get("graphql", {}), RateLimit);
  await assert.rejects(get("graphql", {}), RateLimit);
  assert.ok((await get("search/issues", {})).ok);
});

function comment(body, login = "alex") {
  return {
    body,
    author: { login, __typename: "User" },
    url: "https://github.com/org/demo/issues/2#issuecomment-99",
    createdAt: new Date().toISOString(),
  };
}
test("claim commands and commitments differ from requests to participate", () => {
  for (const text of [
    "/claim",
    "I’m working on this issue.",
    "I'll take this one.",
    "I have started working on it.",
  ])
    assert.equal(detectClaims([comment(text)])[0]?.active, true, text);
  for (const text of [
    "/assign me",
    "Could you assign this issue to me?",
    "Can I work on this?",
    "I'd like to work on this if it's still available.",
  ])
    assert.equal(detectClaims([comment(text)])[0]?.active, false, text);
});
test("withdrawals apply only to the author and duplicates count once", () => {
  const comments = [
    comment("/claim"),
    comment("I am working on this", "sam"),
    comment("Please assign me", "sam"),
    comment("I can't work on this anymore."),
    comment("Can I take this?", "pat"),
  ];
  assert.deepEqual(
    detectClaims(comments).map((c) => [c.author, c.active]),
    [
      ["sam", true],
      ["pat", false],
    ],
  );
  assert.deepEqual(detectClaims([comment("/claim"), comment("/unclaim")]), []);
});
test("ignore stale, quoted, automated, minimized and negative comments", () => {
  const c = comment("/claim");
  assert.deepEqual(
    detectClaims([
      ...[
        "> I'm working on this\nThanks!",
        "~~~\n/claim\n~~~",
        "Is anyone working on this?",
        "Please don't assign me",
        "I won't work on this",
        "<!-- /claim -->",
        "Use `/claim` to volunteer",
      ].map((text) => comment(text)),
      { ...c, author: { __typename: "Bot", login: "app" } },
      { ...c, author: null },
      { ...c, isMinimized: true },
      { ...c, createdAt: new Date(Date.now() - 31 * 86400000).toISOString() },
      { ...c, url: "https://example.com" },
    ]),
    [],
  );
});
test("partial GitHub errors preserve the independent PR or comment signal", async () => {
  const issue = {
    comments: { nodes: [comment("/claim")] },
    closedByPullRequestsReferences: { totalCount: 0, nodes: [] },
  };
  const results = await linkedPRs(
    ["org/demo#1", "org/demo#2"],
    async (query) => {
      assert.match(query, /comments\(last:20\)/);
      return {
        data: { r0: { issue }, r1: { issue } },
        errors: [
          { path: ["r0", "issue", "comments"] },
          { path: ["r1", "issue", "closedByPullRequestsReferences"] },
        ],
      };
    },
  );
  assert.deepEqual(results[0], { count: 0, pulls: [] });
  assert.equal(results[1].count, null);
  assert.equal(results[1].claims[0].active, true);
  assert.equal("body" in results[1].claims[0], false);
});

test("external merge rate excludes team, bots, unknown authors and open PRs", () => {
  const pr = (author_association, merged_at = null) => ({
    author_association,
    merged_at,
    state: "closed",
    user: { type: "User" },
  });
  const prs = [
    pr("NONE", "date"),
    pr("FIRST_TIMER"),
    pr("FIRST_TIME_CONTRIBUTOR", "date"),
    pr("CONTRIBUTOR"),
    pr("OWNER", "date"),
    pr("MEMBER"),
    pr("COLLABORATOR"),
    pr(undefined),
    pr("MANNEQUIN"),
    { ...pr("NONE"), user: null },
    { ...pr("NONE"), user: { type: "Bot" } },
    { ...pr("NONE"), state: "open" },
  ];
  assert.deepEqual(externalAcceptance(prs), {
    merged: 2,
    total: 4,
    percent: 50,
  });
});
test("external acceptance uses the full eligible sample and distinguishes zero from missing data", () => {
  const sample = (total, merged) =>
    externalAcceptance(
      Array.from({ length: total }, (_, i) => ({
        state: "closed",
        user: { type: "User" },
        author_association: "CONTRIBUTOR",
        merged_at: i < merged ? "date" : null,
      })),
    );
  assert.deepEqual(sample(48, 37), { merged: 37, total: 48, percent: 77.1 });
  assert.equal(sample(0, 0).percent, null);
  assert.equal(sample(2, 2).percent, null);
  assert.equal(sample(3, 0).percent, 0);
  assert.equal(sample(3, 3).percent, 100);
});

test("explanations: skillMatches returns matches for language and keyword", () => {
  // Mock issue with repo language and body keywords
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix React bug",
    body: "This issue is about TypeScript and React components",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
    repo_language: "TypeScript",
  };
  const developer = { tech: ["TypeScript", "React", "Go"], prefs: {} };

  const result = skillMatches(issue, developer);

  // TypeScript should match as repository language
  // React should match as keyword in issue description
  // Go should not match
  assert.ok(result !== null);
  assert.equal(result.count, 2);
  assert.equal(result.total, 3);

  // Check TypeScript match
  const tsMatch = result.matches.find((m) => m.technology === "TypeScript");
  assert.ok(tsMatch !== undefined);
  assert.ok(tsMatch.reason.includes("primary language"));
  assert.ok(tsMatch.isLanguageMatch);

  // React should match as keyword in issue description
  const reactMatch = result.matches.find((m) => m.technology === "React");
  assert.ok(reactMatch !== undefined);
  assert.ok(reactMatch.reason.includes("issue"));
  assert.ok(reactMatch.isKeywordMatch);

  // Go should not appear in matches
  const goMatch = result.matches.find((m) => m.technology === "Go");
  assert.ok(goMatch === undefined);
});

test("explanations: skillMatches with empty developer profile", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
  };
  const developer = { tech: [], prefs: {} };

  const result = skillMatches(issue, developer);
  assert.ok(result === null);
});

test("explanations: contributionPreferences good first issue", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: ["good first issue"],
    assigned: 0,
    date: new Date().toISOString(),
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
  };
  const developer = { tech: [], prefs: { first: true } };

  const result = contributionPreferences(issue, developer);

  assert.ok(result !== null);
  assert.equal(result.count, 1);
  assert.equal(result.matched.length, 1);
  assert.ok(result.matched.some((m) => m.key === "first"));
  assert.ok(result.matched.some((m) => m.label.includes("Good first issue")));
});

test("explanations: contributionPreferences unassigned", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
  };
  const developer = { tech: [], prefs: { free: true } };

  const result = contributionPreferences(issue, developer);

  assert.ok(result !== null);
  assert.equal(result.count, 1);
  assert.ok(result.matched.some((m) => m.key === "free"));
});

test("explanations: contributionPreferences age matching", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date(Date.now() - 3 * 86400000).toISOString(), // 3 days ago
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
  };
  const developer = { tech: [], prefs: { age: "7" } };

  const result = contributionPreferences(issue, developer);

  assert.ok(result !== null);
  assert.equal(result.count, 1);
  assert.ok(result.matched.some((m) => m.label.includes("3 day")));
});

test("explanations: contributionPreferences age not matching", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date(Date.now() - 30 * 86400000).toISOString(), // 30 days ago
    matches: [],
    comments: 0,
    url: "https://github.com/org/project/issues/1",
  };
  const developer = { tech: [], prefs: { age: "7" } };

  const result = contributionPreferences(issue, developer);

  assert.ok(result !== null);
  // Should have issues, not matched
  assert.ok(result.issues.some((i) => i.includes("30 days")));
});

test("explanations: availabilityStatus unassigned no PRs no claims", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
  };

  // When linkedPrs is null and claims is [], the function does NOT return null
  // because ![] is false in JavaScript. Test the actual behavior.
  const result = availabilityStatus(issue, null, []);

  // With null linkedPrs and empty claims array, signals will include unassigned
  // but open-prs and claim signals depend on the function logic
  assert.ok(
    result !== null,
    "Should not return null when claims array is provided",
  );
  if (result) {
    // Check what signals are present
    assert.ok(Array.isArray(result.signals), "Signals should be an array");
  }
});

test("explanations: availabilityStatus with open PRs", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 1, // has assignee
    date: new Date().toISOString(),
  };

  const result = availabilityStatus(
    issue,
    {
      count: 1,
      pulls: [{ number: 1, title: "Fix", isDraft: false }],
      claims: [],
    },
    [],
  );

  assert.ok(result !== null);
  assert.ok(result.signals.some((s) => s.status.includes("1 open linked")));
});

test("explanations: availabilityStatus with claims", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Fix bug",
    body: "React issue",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
  };

  const result = availabilityStatus(
    issue,
    {
      count: 0,
      pulls: [],
      claims: [
        {
          author: "alex",
          active: true,
          url: "https://github.com/comment",
          createdAt: new Date().toISOString(),
        },
      ],
    },
    [
      {
        author: "alex",
        active: true,
        url: "https://github.com/comment",
        createdAt: new Date().toISOString(),
      },
    ],
  );

  assert.ok(result !== null);
  assert.ok(result.signals.some((s) => s.status.includes("Possible claim")));
});

test("explanations: repositoryInsights with sufficient data", () => {
  const insights = {
    response: { n: 5, h: 8 },
    review: { n: 4, h: 72 },
    merge: { n: 5, h: 3.5 },
    external: { merged: 37, total: 48, percent: 77.1 },
    sample: 5,
    total: 48,
  };

  const result = repositoryInsights("org/project", insights);

  assert.ok(result !== null);
  assert.equal(result.count, 4);
  assert.ok(result.sections.some((s) => s.label.includes("First response")));
  assert.ok(result.sections.some((s) => s.label.includes("First PR review")));
  assert.ok(result.sections.some((s) => s.label.includes("PR merge time")));
  assert.ok(
    result.sections.some((s) => s.label.includes("External contributor")),
  );
});

test("explanations: repositoryInsights insufficient data", () => {
  const insights = {
    response: { n: 2, h: 8 }, // less than 3
    review: { n: 4, h: 72 },
    merge: { n: 5, h: 3.5 },
    external: { merged: 1, total: 2, percent: null }, // less than 3
    sample: 2,
    total: 2,
  };

  const result = repositoryInsights("org/project", insights);

  assert.ok(result !== null);
  // Should show insufficient data messages
  assert.ok(result.sections.some((s) => s.status === "neutral"));
});

test("explanations: personalizedSummary generates concise text", () => {
  const skillData = {
    count: 3,
    total: 5,
    matches: [
      {
        technology: "TypeScript",
        reason: "TypeScript is the repository's primary language",
        type: "language",
      },
      {
        technology: "React",
        reason: "React is mentioned in the issue description",
        type: "keyword",
      },
      {
        technology: "Tailwind",
        reason: "Tailwind is mentioned in the issue description",
        type: "keyword",
      },
    ],
  };
  const contribData = {
    count: 2,
    total: 3,
    matched: [
      { key: "first", label: "Good first issue" },
      { key: "free", label: "Unassigned" },
    ],
    issues: ["not labeled good first issue"],
  };
  const availability = {
    count: 3,
    signals: [
      { type: "unassigned", status: "✓ No assignee" },
      { type: "open-prs", status: "✓ No open linked pull requests detected" },
      { type: "claim", status: "✓ No recent claim signals detected" },
    ],
  };
  const repoInsights = {
    count: 3,
    sections: [
      {
        key: "response",
        label: "First response",
        value: "8 hours",
        status: "positive",
      },
      {
        key: "review",
        label: "First PR review",
        value: "1.2 days",
        status: "positive",
      },
      {
        key: "merge",
        label: "PR merge time",
        value: "3.5 days",
        status: "positive",
      },
      {
        key: "external",
        label: "External contributor merge rate",
        value: "77.1% (37/48)",
        status: "positive",
      },
    ],
  };

  const summary = personalizedSummary(
    {
      repo: "org/project",
      number: 1,
      title: "Test issue",
      body: "Test",
      labels: [],
      assigned: 0,
      date: new Date().toISOString(),
    },
    skillData,
    contribData,
    availability,
    repoInsights,
  );

  assert.ok(summary.length > 0, "Summary should not be empty");
  // Should be concise - check that it's a string with reasonable length
  assert.ok(typeof summary === "string", "Summary should be a string");
  assert.ok(
    summary.length > 0 && summary.length < 500,
    "Summary should be concise (< 500 chars)",
  );
});

test("explanations: personalizedSummary without developer", () => {
  const summary = personalizedSummary(
    {
      repo: "org/project",
      number: 1,
      title: "Test issue",
      body: "Test",
      labels: [],
      assigned: 0,
      date: new Date().toISOString(),
    },
    null,
    null,
    null,
    null,
  );

  assert.ok(summary === "");
});

test("explanations: shouldShowExplanation returns true when data available", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Test issue",
    body: "TypeScript issue",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
  };
  const developer = { tech: ["TypeScript"], prefs: {} };

  assert.ok(shouldShowExplanation(issue, developer));
});

test("explanations: shouldShowExplanation returns false without developer", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Test issue",
    body: "Test",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
  };

  assert.ok(!shouldShowExplanation(issue, null));
});

test("explanations: shouldShowExplanation returns false without skill matches", () => {
  const issue = {
    repo: "org/project",
    number: 1,
    title: "Test issue",
    body: "No matching tech",
    labels: [],
    assigned: 0,
    date: new Date().toISOString(),
  };
  const developer = { tech: ["Python"], prefs: {} };

  assert.ok(!shouldShowExplanation(issue, developer));
});

test("quickWins: selection selects beginner-friendly issues", () => {
  // Mock issues
  const issues = [
    {
      url: "https://github.com/org/project1/issues/1",
      repo: "org/project1",
      number: 1,
      title: "Fix bug in dashboard",
      body: "The dashboard crashes when loading",
      labels: ["good first issue"],
      assigned: 0,
      date: new Date(Date.now() - 2 * 86400000).toISOString(),
      assigned: 0,
    },
    {
      url: "https://github.com/org/project2/issues/1",
      repo: "org/project2",
      number: 1,
      title: "Fix login bug",
      body: "Login page shows error",
      labels: ["bug"],
      assigned: 1, // assigned - should be filtered out
      date: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
    {
      url: "https://github.com/org/project3/issues/1",
      repo: "org/project3",
      number: 1,
      title: "Update README",
      body: "README needs updating",
      labels: ["good first issue"],
      assigned: 0,
      date: new Date(Date.now() - 5 * 86400000).toISOString(),
    },
    {
      url: "https://github.com/org/project4/issues/1",
      repo: "org/project4",
      number: 1,
      title: "Refactor config",
      body: "Move config to external file",
      labels: ["enhancement"],
      assigned: 0,
      date: new Date(Date.now() - 1 * 86400000).toISOString(),
    },
  ];

  const developer = { tech: ["JavaScript"], prefs: {} };

  // Mock caches (no linked PRs, no claims)
  const linkedCache = {
    "https://github.com/org/project1/issues/1": {
      count: 0,
      pulls: [],
      claims: [],
    },
    "https://github.com/org/project2/issues/1": {
      count: 0,
      pulls: [],
      claims: [],
    },
    "https://github.com/org/project3/issues/1": {
      count: 0,
      pulls: [],
      claims: [],
    },
    "https://github.com/org/project4/issues/1": {
      count: 0,
      pulls: [],
      claims: [],
    },
  };

  const claimsCache = {
    "https://github.com/org/project1/issues/1": [],
    "https://github.com/org/project2/issues/1": [],
    "https://github.com/org/project3/issues/1": [],
    "https://github.com/org/project4/issues/1": [],
  };

  const result = quickWins(issues, developer, linkedCache, claimsCache);

  // Should select issue1 (good first issue, unassigned, no PRs, no claims) and issue3
  // Issue2 is assigned, issue4 is enhancement not good first issue
  assert.ok(result !== null);
  assert.ok(result.length >= 1, "Should find at least 1 Quick Wins issue");

  // Check that selected issues have good first issue label
  result.forEach((selected) => {
    assert.ok(
      selected.issue.labels.includes("good first issue"),
      "Selected issue should have good first issue label",
    );
    assert.ok(
      selected.issue.assigned === 0,
      "Selected issue should be unassigned",
    );
  });
});

test("quickWins: returns null when no issues match", () => {
  const issues = [
    {
      url: "https://github.com/org/project/issues/1",
      repo: "org/project",
      number: 1,
      title: "Some issue",
      body: "No beginner signals",
      labels: ["enhancement"],
      assigned: 0,
      date: new Date().toISOString(),
    },
  ];

  const developer = { tech: ["JavaScript"], prefs: {} };

  const linkedCache = {
    "https://github.com/org/project/issues/1": {
      count: 0,
      pulls: [],
      claims: [],
    },
  };

  const claimsCache = {
    "https://github.com/org/project/issues/1": [],
  };

  const result = quickWins(issues, developer, linkedCache, claimsCache);

  // Should return null since no good first issue label
  assert.ok(
    result === null,
    "Should return null when no issues have good first issue label",
  );
});

test("explanations avoid unsupported all-types and unverified claim matches", () => {
  const issue = {
    assigned: 0,
    labels: ["good first issue"],
    date: new Date().toISOString(),
    title: "test",
    body: "",
  };
  const pref = contributionPreferences(issue, {
    prefs: { type: "All types", age: "0", low: true },
  });
  assert.deepEqual(pref.matched, []);
  assert.deepEqual(pref.issues, []);
  assert.equal(
    quickWins([issue], null, { [issue.url]: { count: 0 } }, {}),
    null,
  );
  const insights = repositoryInsights("org/repo", {
    review: { n: 3, h: 72 },
    merge: { n: 3, h: 24 },
  });
  assert.equal(
    insights.sections.find((x) => x.key === "review").value,
    "72 hours",
  );
  assert.equal(
    insights.sections.find((x) => x.key === "merge").value,
    "24 hours",
  );
});
