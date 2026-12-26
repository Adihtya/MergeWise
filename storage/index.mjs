export async function createStore() {
  const driver = process.env.MERGEWISE_STORAGE || "sqlite";
  if (driver === "sqlite") {
    if (process.env.K_SERVICE)
      throw Error("Cloud runtime requires Firestore storage.");
    const { sqliteStore } = await import("./sqlite.mjs");
    return sqliteStore(process.env.MERGEWISE_DB || "mergewise.sqlite");
  }
  if (driver !== "firestore") throw Error("Unknown storage driver");
  const { getApps, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  if (!getApps().length) initializeApp();
  const { firestoreStore } = await import("./firestore.mjs");
  return firestoreStore(getFirestore());
}
