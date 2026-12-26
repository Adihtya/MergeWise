// Spark does not include TTL deletes. Run this bounded cleanup manually.
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
if (!process.env.GCLOUD_PROJECT) throw Error("Set GCLOUD_PROJECT explicitly.");
if (
  !process.env.FIRESTORE_EMULATOR_HOST &&
  !process.argv.includes("--production")
)
  throw Error("Production cleanup requires --production.");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
try {
  const expired = await db
    .collection("sessions")
    .where("until", "<=", Date.now())
    .limit(100)
    .get();
  if (process.argv.includes("--apply")) {
    const batch = db.batch();
    for (const doc of expired.docs) batch.delete(doc.ref);
    if (expired.size) await batch.commit();
  }
  console.log(
    `${process.argv.includes("--apply") ? "Deleted" : "Would delete"} ${expired.size} expired sessions (maximum 100 per run).`,
  );
} finally {
  await db.terminate();
}
