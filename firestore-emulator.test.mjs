import { test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { firestoreStore } from "./storage/firestore.mjs";
import { randomBytes } from "node:crypto";
test("real Firestore emulator transactions, cross-instance sessions and logout", async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST)
    throw Error(
      "Start the Firestore emulator and set FIRESTORE_EMULATOR_HOST. This test never uses production.",
    );
  const app = initializeApp({ projectId: "demo-mergewise" });
  const db = getFirestore(app);
  const a = firestoreStore(db),
    b = firestoreStore(db);
  const id = "test-" + randomBytes(10).toString("hex");
  const sid = randomBytes(32).toString("hex");
  try {
    await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        (i % 2 ? a : b).updateProfile(id, (p) => {
          p.saved.push({ url: String(i) });
        }),
      ),
    );
    assert.equal((await b.readProfile(id)).saved.length, 4);
    await a.updateProfile(id, (p) => {
      p.searchesRevision = 1;
      p.searches = [{ id: "s" }];
    });
    await assert.rejects(
      b.updateProfile(id, (p) => {
        if (p.searchesRevision !== 0) throw Error("conflict");
      }),
      /conflict/,
    );
    assert.equal((await a.readProfile(id)).searches.length, 1);
    await a.replaceSession(null, sid, {
      state: "one-use",
      until: Date.now() + 60000,
    });
    assert.equal((await b.getSession(sid)).state, "one-use");
    const denied = await fetch(
      "http://" +
        process.env.FIRESTORE_EMULATOR_HOST +
        "/v1/projects/demo-mergewise/databases/(default)/documents/profiles/" +
        id,
    );
    assert.equal(denied.status, 403);
    const result = await Promise.all([
      a.consumeState(sid, "one-use"),
      b.consumeState(sid, "one-use"),
    ]);
    assert.equal(result.filter(Boolean).length, 1);
    await a.replaceSession(null, sid, { user: { id }, until: Date.now() - 1 });
    assert.equal(await b.getSession(sid), null);
    await b.deleteSession(sid);
  } finally {
    await db.collection("profiles").doc(id).delete();
    await a.deleteSession(sid);
    await db.terminate();
    await deleteApp(app);
  }
});

test("Spark session cleanup is dry-run by default, bounded, and preserves live sessions", async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST)
    throw Error("This test requires the emulator.");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const exec = promisify(execFile);
  const app = initializeApp({ projectId: "demo-mergewise" }, "cleanup-test");
  const db = getFirestore(app);
  const prefix = "cleanup-" + randomBytes(10).toString("hex");
  const refs = Array.from({ length: 102 }, (_, i) =>
    db.collection("sessions").doc(prefix + i),
  );
  const active = db.collection("sessions").doc(prefix + "live");
  const run = (...args) =>
    exec(process.execPath, ["scripts/cleanup-sessions.mjs", ...args], {
      env: { ...process.env, GCLOUD_PROJECT: "demo-mergewise" },
    });
  try {
    const seed = db.batch();
    for (const ref of refs) seed.set(ref, { until: 1 });
    seed.set(active, { until: Date.now() + 3600000 });
    await seed.commit();
    assert.match((await run()).stdout, /Would delete 100/);
    assert.equal(
      (await db.getAll(...refs)).filter((x) => x.exists).length,
      102,
    );
    assert.match((await run("--apply")).stdout, /Deleted 100/);
    assert.equal((await db.getAll(...refs)).filter((x) => x.exists).length, 2);
    await run("--apply");
    assert.equal((await db.getAll(...refs)).filter((x) => x.exists).length, 0);
    assert.equal((await active.get()).exists, true);
  } finally {
    const remove = db.batch();
    for (const ref of [...refs, active]) remove.delete(ref);
    await remove.commit();
    await db.terminate();
    await deleteApp(app);
  }
});
