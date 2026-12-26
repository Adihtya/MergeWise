import { DatabaseSync } from "node:sqlite";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const args = process.argv.slice(2),
  apply = args.includes("--apply");
const source = args.find((x) => !x.startsWith("--"));
if (!source)
  throw Error(
    "Usage: node scripts/migrate-profiles.mjs PATH [--apply] [--production]",
  );
const db = new DatabaseSync(source, { readOnly: true });
const rows = db.prepare("SELECT id,data FROM profiles").all();
db.close();
const profiles = rows.map((row) => {
  const profile = JSON.parse(row.data);
  if (!profile || typeof profile !== "object" || Array.isArray(profile))
    throw Error("Invalid profile JSON");
  if (Buffer.byteLength(JSON.stringify(profile)) > 800000)
    throw Error("A profile exceeds the cloud size limit");
  return { id: String(row.id), profile };
});
console.log(
  "Validated " +
    profiles.length +
    " profiles. Sessions and tokens will not be migrated.",
);
if (apply) {
  if (!process.env.FIRESTORE_EMULATOR_HOST && !args.includes("--production"))
    throw Error(
      "Production import requires --production in addition to --apply.",
    );
  if (!process.env.GCLOUD_PROJECT)
    throw Error("Set GCLOUD_PROJECT explicitly.");
  initializeApp({ projectId: process.env.GCLOUD_PROJECT });
  const firestore = getFirestore();
  let created = 0,
    existing = 0;
  for (const { id, profile } of profiles) {
    const result = await firestore.runTransaction(async (tx) => {
      const ref = firestore.collection("profiles").doc(id);
      if ((await tx.get(ref)).exists) return false;
      tx.create(ref, { profile, updatedAt: new Date() });
      return true;
    });
    if (result) created++;
    else existing++;
  }
  console.log(
    "Created " +
      created +
      " profiles; preserved " +
      existing +
      " existing profiles.",
  );
  await firestore.terminate();
} else console.log("Dry run only. No Firebase connection made.");
