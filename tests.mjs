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
      PORT: "44173",
      APP_URL: host,
      GITHUB_CLIENT_ID: "",
      GITHUB_CLIENT_SECRET: "",
    },
  });
  t.after(() => server.kill());
  await once(server.stdout, "data");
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
      assert.deepEqual(errors, []);
      await p.close();
    });
  await t.test(
    "simulated account detection, profile sync and sign out",
    async () => {
      const p = await b.newPage();
      p.setDefaultTimeout(5000);
      let data,
        logged = true;
      await p.route("**/me", (r) =>
        r.fulfill({
          json: logged ? { user: { login: "example", id: 42 } } : {},
        }),
      );
      await p.route("**/detect", (r) => r.fulfill({ json: ["Python", "Go"] }));
      await p.route("**/profile", (r) => {
        data = r.request().postDataJSON();
        return r.fulfill({ json: {} });
      });
      await p.route("**/search?*", (r) => r.fulfill({ json: { items: [] } }));
      await p.route("**/logout", (r) => {
        logged = false;
        return r.fulfill({ json: {} });
      });
      await p.goto(host);
      await p.getByText(/No matches/).waitFor();
      assert.equal(await p.locator("#chips .on").count(), 2);
      await p.click("#login");
      await p.click("#out");
      await p.getByText("Sign in with GitHub").waitFor();
      assert.deepEqual(data.tech, ["Python", "Go"]);
    },
  );
});
