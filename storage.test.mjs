import { test } from "node:test";
import assert from "node:assert/strict";
import { sqliteStore } from "./storage/sqlite.mjs";
import { firestoreStore } from "./storage/firestore.mjs";
// A deterministic transactional double checks adapter semantics, not SDK interoperability.
function fakeFirestore() {
  const docs = new Map();
  let tail = Promise.resolve();
  const ref = (c, id) => ({
    path: c + "/" + id,
    async delete() {
      docs.delete(this.path);
    },
    async get() {
      return { data: () => structuredClone(docs.get(this.path)) };
    },
  });
  return {
    docs,
    collection: (c) => ({ doc: (id) => ref(c, id) }),
    batch() {
      let writes = [];
      return {
        delete: (r) => writes.push(() => docs.delete(r.path)),
        set: (r, d) => writes.push(() => docs.set(r.path, structuredClone(d))),
        async commit() {
          writes.forEach((f) => f());
        },
      };
    },
    runTransaction(fn) {
      const p = tail.then(async () => {
        const writes = [];
        const result = await fn({
          get: (r) => r.get(),
          set: (r, d) =>
            writes.push(() => docs.set(r.path, structuredClone(d))),
          delete: (r) => writes.push(() => docs.delete(r.path)),
        });
        writes.forEach((f) => f());
        return result;
      });
      tail = p.catch(() => {});
      return p;
    },
  };
}
for (const driver of ["sqlite", "firestore"])
  test(
    driver +
      " storage preserves updates, conflicts, persistent sessions and expiry",
    async () => {
      let now = 100;
      const db = fakeFirestore();
      const store =
        driver === "sqlite"
          ? sqliteStore(":memory:", () => now)
          : firestoreStore(db, () => now);
      const add = (url) =>
        store.updateProfile(7, (p) => {
          p.saved.push({ url });
          return p.saved.length;
        });
      await Promise.all([add("a"), add("b")]);
      assert.equal((await store.readProfile(7)).saved.length, 2);
      await store.updateProfile(7, (p) => {
        p.searchesRevision = 1;
        p.searches = [{ id: "s" }];
        p.developer = { tech: ["Python"] };
      });
      await assert.rejects(
        store.updateProfile(7, (p) => {
          p.saved = [];
          throw Error("conflict");
        }),
        /conflict/,
      );
      assert.equal((await store.readProfile(7)).saved.length, 2);
      const sid = "a".repeat(64),
        next = "b".repeat(64);
      await store.replaceSession(null, sid, { state: "state", until: 200 });
      assert.equal(await store.consumeState(sid, "wrong"), false);
      assert.deepEqual(
        await Promise.all([
          store.consumeState(sid, "state"),
          store.consumeState(sid, "state"),
        ]),
        [true, false],
      );
      await store.replaceSession(null, sid, { user: { id: 7 }, until: 200 });
      await store.replaceSession(sid, next, { user: { id: 7 }, until: 200 });
      assert.equal(await store.getSession(sid), null);
      assert.equal((await store.getSession(next)).user.id, 7);
      now = 200;
      assert.equal(await store.getSession(next), null);
      await store.deleteSession(next);
      assert.equal((await store.readProfile(7)).developer.tech[0], "Python");
      if (driver === "firestore")
        assert.equal(db.docs.has("sessions/" + next), false);
      store.close?.();
    },
  );

test("SQLite account data and sessions survive reopening without changing older profile fields", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "mergewise-storage-"));
  let store;
  try {
    const path = join(dir, "test.sqlite");
    store = sqliteStore(path);
    await store.updateProfile(123, (p) => {
      p.saved = [{ url: "https://github.com/org/repo/issues/1" }];
      p.searchesRevision = 3;
      p.searches = [{ id: "old", name: "Older search" }];
      p.legacy = { kept: true };
    });
    const cookie = "c".repeat(64);
    await store.replaceSession(null, cookie, {
      user: { id: 123 },
      until: Date.now() + 60000,
    });
    store.close();
    store = sqliteStore(path);
    assert.equal((await store.getSession(cookie)).user.id, 123);
    const profile = await store.readProfile(123);
    assert.equal(profile.searchesRevision, 3);
    assert.equal(profile.legacy.kept, true);
    assert.equal(profile.saved.length, 1);
  } finally {
    store?.close();
    await rm(dir, { recursive: true, force: true });
  }
});
