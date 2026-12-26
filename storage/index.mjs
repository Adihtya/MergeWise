export async function createStore() {
  const driver = process.env.MERGEWISE_STORAGE || "sqlite";
  if (driver === "sqlite") {
    if (process.env.K_SERVICE)
      throw Error("Cloud runtime requires Firestore storage.");
    const { sqliteStore } = await import("./sqlite.mjs");
    return sqliteStore(process.env.MERGEWISE_DB || "mergewise.sqlite");
  }
  if (driver !== "firestore") throw Error("Unknown storage driver");
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  if (!getApps().length) {
    let options;
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        if (process.env.GCLOUD_PROJECT && account.project_id !== process.env.GCLOUD_PROJECT)
          throw Error("Project mismatch");
        options = { credential: cert(account), projectId: account.project_id };
      } catch {
        throw Error("Invalid backend service-account configuration.");
      }
    }
    initializeApp(options);
  }
  const { firestoreStore } = await import("./firestore.mjs");
  return firestoreStore(getFirestore());
}
