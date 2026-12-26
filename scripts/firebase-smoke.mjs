import assert from "node:assert/strict";
const origin = "http://127.0.0.1:5500";
const page = await fetch(origin);
assert.equal(page.status, 200);
assert.match(await page.text(), /MergeWise/);
for (const asset of [
  "/app.js",
  "/icons.js",
  "/markdown.js",
  "/highlight.js",
  "/explanations.mjs",
  "/style.css",
])
  assert.equal((await fetch(origin + asset)).status, 200, asset);
const me = await (await fetch(origin + "/me")).json();
assert.equal(me.enabled, true);
assert.equal(me.user, undefined);
const login = await fetch(origin + "/login", { redirect: "manual" });
assert.equal(login.status, 302);
const url = new URL(login.headers.get("location"));
assert.equal(url.hostname, "github.com");
assert.equal(url.searchParams.get("redirect_uri"), origin + "/callback");
assert.equal(url.searchParams.get("client_id"), "emulator-client");
const cookie = login.headers.get("set-cookie");
assert.match(cookie, /__session=/);
assert.match(cookie, /HttpOnly/);
const profile = await fetch(origin + "/profile", {
  method: "POST",
  headers: { origin },
  body: "{}",
});
assert.equal(profile.status, 401);
const rejected = await fetch(origin + "/callback?code=fake&state=wrong", {
  redirect: "manual",
  headers: { cookie: cookie.split(";")[0] },
});
assert.equal(rejected.headers.get("location"), "/?failed");
console.log(
  "Hosting + Functions static assets, OAuth redirect/cookie, guest auth and invalid callback checks passed.",
);
