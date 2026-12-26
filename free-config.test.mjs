import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";

test("free deployment package excludes paid compute and credentials and restricts the backend", async () => {
  const config = JSON.parse(
    await readFile(".firebase-build/firebase.spark.json", "utf8"),
  );
  assert.equal(config.functions, undefined);
  assert.deepEqual(config.hosting.rewrites, []);
  const indexes = JSON.parse(
    await readFile(".firebase-build/firestore.indexes.json", "utf8"),
  );
  assert.ok(indexes.fieldOverrides.every((x) => !x.ttl));
  const publicFiles = await readdir(".firebase-build/hosting");
  assert.ok(publicFiles.includes("network.mjs"));
  assert.ok(publicFiles.includes("searches.mjs"));
  assert.ok(publicFiles.includes("explanations.mjs"));
  assert.ok(
    !publicFiles.some(
      (x) => x.startsWith(".") || /server|sqlite|firebase-admin/.test(x),
    ),
  );
  const csp = config.hosting.headers[0].headers.find(
    (x) => x.key === "Content-Security-Policy",
  ).value;
  assert.match(csp, /connect-src 'self' https?:\/\/[^;]+;/);
  assert.ok(!csp.includes("connect-src *"));
  const secrets = [];
  for (const env of [".env", ".env.production.local"]) {
    const content = await readFile(env, "utf8").catch(() => "");
    const secret = content
      .match(/^GITHUB_CLIENT_SECRET=(.*)$/m)?.[1]
      ?.trim()
      .replace(/^['"]|['"]$/g, "");
    if (secret && secret.length > 8) secrets.push(secret);
  }
  for (const file of publicFiles) {
    const content = await readFile(".firebase-build/hosting/" + file, "utf8");
    for (const secret of secrets)
      assert.equal(
        content.includes(secret),
        false,
        "Private OAuth credential must not occur in Hosting assets",
      );
  }
  for (const backend of [
    "http://evil.example",
    "https://example.com/path",
    "https://user:pass@example.com",
    "ftp://localhost",
  ]) {
    const result = spawnSync(process.execPath, ["scripts/build-free.mjs"], {
      env: { ...process.env, BACKEND_URL: backend },
      encoding: "utf8",
    });
    assert.notEqual(
      result.status,
      0,
      "Unsafe backend origin must be rejected before build",
    );
  }
  assert.match(
    await readFile("render.yaml", "utf8"),
    /plan: free\s+autoDeployTrigger: [\"']?off[\"']?/,
  );
});

test("malformed or wrong-project JSON credentials fail without exposing the credential", () => {
  for (const value of ["private-test-value-not-json", JSON.stringify({project_id:"wrong-project",private_key:"private-test-value"})]) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", "import('./storage/index.mjs').then(m => m.createStore())"], {
      env: {...process.env, MERGEWISE_STORAGE:"firestore", GCLOUD_PROJECT:"demo-mergewise", FIREBASE_SERVICE_ACCOUNT_JSON:value}, encoding:"utf8",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid backend service-account configuration/);
    assert.equal(result.stderr.includes("private-test-value"), false);
  }
});
