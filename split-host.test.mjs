import { normalizeSearchSettings } from "./searches.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { chromium } from "playwright";
const front = process.env.SPLIT_FRONT_ORIGIN || "http://127.0.0.1:44181",
  back = "http://127.0.0.1:44182";
const hex = () => randomBytes(32).toString("hex");
const digest = (s) => createHash("sha256").update(s).digest("hex");

test(
  "separate Hosting frontend and backend: OAuth handoff, CORS, browser sessions and sync",
  { timeout: 90000 },
  async (t) => {
    const stub = `globalThis.fetch=async(url,options)=>{
    if(url==="https://github.com/login/oauth/access_token" && options.body.get("redirect_uri")===process.env.RENDER_EXTERNAL_URL+"/callback" && options.body.get("code")==="valid") return Response.json({access_token:"fixture-token"});
    if(url==="https://api.github.com/user") return Response.json({login:"fixture-user",id:987654});
    if(url.startsWith("https://api.github.com/search/issues?")) return Response.json({items:[],total_count:0});
    throw Error("Unexpected fixture GitHub request");
  };`;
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
          APP_URL: front,
          BACKEND_URL: "",
          RENDER_EXTERNAL_URL: back,
          HOST: "127.0.0.1",
          PORT: "44182",
          GITHUB_CLIENT_ID: "fixture-client",
          GITHUB_CLIENT_SECRET: "fixture-secret",
          MERGEWISE_DB: ":memory:",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    t.after(() => child.kill());
    let errors = "";
    child.stderr.on("data", (s) => {
      errors += s;
    });
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error(errors);
      }),
    ]);
    const get = (path, headers = {}) =>
      fetch(back + path, { headers, redirect: "manual" });
    const post = (path, data, headers = {}) =>
      fetch(back + path, {
        method: "POST",
        headers: {
          origin: front,
          "content-type": "application/json",
          ...headers,
        },
        body: JSON.stringify(data),
      });
    assert.equal((await get("/health")).status, 200);
    assert.equal(
      (await get("/me", { origin: "https://evil.example" })).status,
      403,
    );
    const preflight = await fetch(back + "/profile", {
      method: "OPTIONS",
      headers: {
        origin: front,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), front);
    assert.equal(
      preflight.headers.get("access-control-allow-credentials"),
      null,
    );
    assert.equal((await get("/login")).status, 400);
    assert.equal((await post("/profile", {})).status, 401);
    assert.equal(
      (await post("/session", { code: hex(), verifier: hex() })).status,
      401,
    );
    assert.equal(
      (await post("/session", {}, { origin: "https://evil.example" })).status,
      403,
    );
    const verifier = hex();
    const login = await get("/login?challenge=" + digest(verifier));
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const auth = new URL(login.headers.get("location"));
    assert.equal(auth.searchParams.get("redirect_uri"), back + "/callback");
    const callbackPath =
      "/callback?code=valid&state=" + auth.searchParams.get("state");
    assert.equal(
      (await get(callbackPath)).headers.get("location"),
      front + "/?failed",
    );
    const callback = await get(callbackPath, { cookie });
    const code = new URL(callback.headers.get("location")).hash.slice(6);
    assert.match(code, /^[a-f0-9]{64}$/);
    assert.equal(
      (
        await (
          await get("/me", { authorization: "Bearer " + code, origin: front })
        ).json()
      ).user,
      undefined,
    );
    assert.equal(
      (
        await post(
          "/profile",
          { account: 987654 },
          { authorization: "Bearer " + code },
        )
      ).status,
      401,
    );

    assert.equal(
      (await get(callbackPath, { cookie })).headers.get("location"),
      front + "/?failed",
    );
    assert.equal(
      (await post("/session", { code, verifier: hex() })).status,
      401,
    );
    const exchanges = await Promise.all([
      post("/session", { code, verifier }),
      post("/session", { code, verifier }),
    ]);
    assert.deepEqual(exchanges.map((r) => r.status).sort(), [200, 401]);
    const token = (await exchanges.find((r) => r.status === 200).json()).token;
    assert.equal(
      (
        await (
          await get("/me", { authorization: "Bearer " + token, origin: front })
        ).json()
      ).user.login,
      "fixture-user",
    );
    await post("/logout", {}, { authorization: "Bearer " + token });
    assert.equal(
      (
        await (
          await get("/me", { authorization: "Bearer " + token, origin: front })
        ).json()
      ).user,
      undefined,
    );

    // Serve generated Hosting files independently; all API traffic crosses origins.
    const root = resolve(".firebase-build/hosting");
    const config = JSON.parse(
      await readFile(".firebase-build/firebase.spark.json", "utf8"),
    );
    assert.equal(config.functions, undefined);
    assert.equal(config.hosting.rewrites.length, 0);
    const files = createServer(async (req, res) => {
      try {
        const pathname = new URL(req.url, front).pathname;
        const path = resolve(
          root,
          "." + (pathname === "/" ? "/index.html" : pathname),
        );
        if (!path.startsWith(root + "/")) throw Error("bad path");
        for (const h of config.hosting.headers[0].headers)
          res.setHeader(h.key, h.value);
        res.setHeader(
          "Content-Type",
          {
            ".html": "text/html",
            ".js": "text/javascript",
            ".mjs": "text/javascript",
            ".css": "text/css",
          }[extname(path)] || "application/octet-stream",
        );
        res.end(await readFile(path));
      } catch {
        res.writeHead(404).end();
      }
    });
    if (!process.env.SPLIT_FRONT_ORIGIN) {
      await new Promise((done) => files.listen(44181, "127.0.0.1", done));
      t.after(
        () =>
          new Promise((done) => {
            files.closeAllConnections();
            files.close(done);
          }),
      );
    }
    const browser = await chromium.launch({
      args: ["--test-third-party-cookie-phaseout"],
    });
    t.after(() => browser.close());
    const contexts = [await browser.newContext(), await browser.newContext()];
    const pages = [];
    for (const context of contexts) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("https://github.com/**", (route) => route.abort());
      await page.route(back + "/login**", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        const url = new URL(response.headers().location);
        assert.equal(url.origin, "https://github.com");
        // Simulate the provider redirect, preserving the real backend state cookie.
        await route.fulfill({
          response,
          status: 302,
          headers: {
            ...response.headers(),
            location:
              back +
              "/callback?code=valid&state=" +
              url.searchParams.get("state"),
          },
        });
      });
      let interrupted = false;
      await page.route(back + "/session", async (route) => {
        if (!interrupted) { interrupted = true; await route.abort(); }
        else await route.continue();
      });
      await page.goto(front);
      await page
        .locator("#login")
        .filter({ hasText: "Sign in with GitHub" })
        .waitFor();
      await page.locator("#login").click();
      await page.locator("#toast").filter({hasText: "Reload to retry"}).waitFor();
      assert.equal(new URL(page.url()).hash, "");
      await page.reload();
      await page
        .locator("#login")
        .filter({ hasText: "fixture-user" })
        .waitFor({ timeout: 10000 })
        .catch(async (error) => {
          throw Error(
            error.message +
              " URL=" +
              page.url() +
              " PAGE=" +
              (await page.locator("body").innerText()).slice(-2000) +
              " ERRORS=" +
              errors.join(";"),
          );
        });
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(
        (await context.cookies(back)).some(
          (c) => c.name === "__session" && !c.httpOnly,
        ),
        false,
      );
      const outgoing = [];
      page.on("request", (r) => {
        if (r.url().startsWith(back)) outgoing.push(r);
      });
      const me = await page.evaluate(async () =>
        (await (await import("/network.mjs")).request("me")).json(),
      );
      assert.equal(me.user.login, "fixture-user");
      assert.ok(
        outgoing.some((r) => r.headers().authorization?.startsWith("Bearer ")),
      );
      assert.ok(outgoing.every((r) => !r.headers().cookie));
      assert.deepEqual(errors, []);
      pages.push(page);
    }
    const call = (page, path, data) =>
      page.evaluate(
        async ({ path, data }) => {
          const response = await (
            await import("/network.mjs")
          ).request(path, data);
          return { status: response.status, body: await response.json() };
        },
        { path, data },
      );
    const issue = {
      url: "https://github.com/fixture/repo/issues/1",
      title: "Fixture",
      repo: "fixture/repo",
      number: 1,
      labels: [],
    };
    assert.equal(
      (
        await call(pages[0], "profile", {
          account: 987654,
          action: "bookmark",
          url: issue.url,
          issue,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(pages[1], "me")).body.profile.saved[0].url,
      issue.url,
    );
    const developer = { tech: ["JavaScript"], first: true };
    assert.equal(
      (
        await call(pages[1], "profile", {
          account: 987654,
          action: "developer",
          previous: null,
          developer,
          tech: [],
          prefs: {},
        })
      ).status,
      200,
    );
    assert.deepEqual(
      (await call(pages[0], "me")).body.profile.developer,
      developer,
    );
    assert.equal(
      (
        await call(pages[0], "profile", {
          account: 987654,
          action: "search-create",
          revision: 0,
          name: "Free host",
          settings: normalizeSearchSettings({}).settings,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(pages[1], "me")).body.profile.searches[0].name,
      "Free host",
    );
    assert.equal(
      (
        await call(pages[1], "profile", {
          account: 987654,
          action: "search-create",
          revision: 0,
          name: "Conflict",
          settings: normalizeSearchSettings({}).settings,
        })
      ).status,
      409,
    );
    await pages[0].reload();
    await pages[0]
      .locator("#login")
      .filter({ hasText: "fixture-user" })
      .waitFor();
    await call(pages[0], "logout", {});
    await pages[0].evaluate(async () =>
      (await import("/network.mjs")).clearSession(),
    );
    assert.equal((await call(pages[0], "me")).body.user, undefined);
    assert.equal((await call(pages[1], "me")).body.user.login, "fixture-user");

    const blocked = await browser.newContext();
    await blocked.addInitScript(() => {
      const get = Storage.prototype.getItem;
      const set = Storage.prototype.setItem;
      Storage.prototype.getItem = function (...args) {
        if (this === sessionStorage) throw Error("storage blocked");
        return get.apply(this, args);
      };
      Storage.prototype.setItem = function (...args) {
        if (this === sessionStorage) throw Error("storage blocked");
        return set.apply(this, args);
      };
    });
    const guest = await blocked.newPage();
    await guest.goto(front);
    await guest
      .locator("#login")
      .filter({ hasText: "Sign in with GitHub" })
      .waitFor();
    await guest.locator("#login").click();
    await guest
      .locator("#toast")
      .filter({ hasText: "Enable browser session storage" })
      .waitFor();
    assert.equal((await call(guest, "me")).status, 200);
    await blocked.close();
  },
);
