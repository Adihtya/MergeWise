import { createHash } from "node:crypto";
const sessionId = (id) => createHash("sha256").update(id).digest("hex");
export function firestoreStore(db, now = Date.now) {
  const profileRef = (id) => db.collection("profiles").doc(String(id));
  const sessionRef = (id) => db.collection("sessions").doc(sessionId(id));
  return {
    async readProfile(id) {
      return (await profileRef(id).get()).data()?.profile ?? null;
    },
    async updateProfile(id, mutate) {
      return db.runTransaction(async (tx) => {
        const ref = profileRef(id);
        const profile = (await tx.get(ref)).data()?.profile ?? {
          tech: [],
          saved: [],
        };
        const result = mutate(profile);
        // Keep JSON data in one document so all account mutations are atomic.
        const json = JSON.stringify(profile);
        if (Buffer.byteLength(json) > 800000)
          throw Object.assign(Error("Profile exceeds cloud storage limit."), {
            localStatus: 413,
          });
        tx.set(ref, { profile: JSON.parse(json), updatedAt: new Date(now()) });
        return result;
      });
    },
    async getSession(id) {
      if (!id) return null;
      const data = (await sessionRef(id).get()).data();
      return data && data.until > now() ? data : null;
    },
    async replaceSession(oldId, id, data) {
      const batch = db.batch();
      if (oldId) batch.delete(sessionRef(oldId));
      batch.set(sessionRef(id), { ...data, expiresAt: new Date(data.until) });
      await batch.commit();
    },
    async deleteSession(id) {
      if (id) await sessionRef(id).delete();
    },
    async consumeState(id, state) {
      if (!id) return false;
      return db.runTransaction(async (tx) => {
        const ref = sessionRef(id),
          data = (await tx.get(ref)).data();
        if (!data || data.until <= now() || data.state !== state) return false;
        tx.delete(ref);
        return true;
      });
    },
  };
}
