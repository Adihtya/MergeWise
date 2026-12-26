import { DatabaseSync } from "node:sqlite";
export function sqliteStore(filename, now = Date.now) {
  const db = new DatabaseSync(filename);
  db.exec(
    "CREATE TABLE IF NOT EXISTS profiles (id INTEGER PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,data TEXT)",
  );
  const readProfile = (id) =>
    JSON.parse(
      db.prepare("SELECT data FROM profiles WHERE id=?").get(id)?.data ||
        "null",
    );
  return {
    async readProfile(id) {
      return readProfile(id);
    },
    async updateProfile(id, mutate) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const profile = readProfile(id) || { tech: [], saved: [] };
        const result = mutate(profile);
        db.prepare("INSERT OR REPLACE INTO profiles VALUES (?,?)").run(
          id,
          JSON.stringify(profile),
        );
        db.exec("COMMIT");
        return result;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    async getSession(id) {
      if (!id) return null;
      const data = JSON.parse(
        db.prepare("SELECT data FROM sessions WHERE id=?").get(id)?.data ||
          "null",
      );
      return data && data.until > now() ? data : null;
    },
    async replaceSession(oldId, id, data) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (oldId) db.prepare("DELETE FROM sessions WHERE id=?").run(oldId);
        db.prepare("INSERT INTO sessions VALUES (?,?)").run(
          id,
          JSON.stringify(data),
        );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    async deleteSession(id) {
      if (id) db.prepare("DELETE FROM sessions WHERE id=?").run(id);
    },
    async consumeState(id, state) {
      if (!id) return false;
      db.exec("BEGIN IMMEDIATE");
      try {
        const data = JSON.parse(
          db.prepare("SELECT data FROM sessions WHERE id=?").get(id)?.data ||
            "null",
        );
        const valid = !!data && data.until > now() && data.state === state;
        if (valid) db.prepare("DELETE FROM sessions WHERE id=?").run(id);
        db.exec("COMMIT");
        return valid;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    close() {
      db.close();
    },
  };
}
