import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
const clientSecret = defineSecret("GITHUB_CLIENT_SECRET");
const clientId = defineString("GITHUB_CLIENT_ID");
const appUrl = defineString("APP_URL");
let handlerPromise;
export const api = onRequest(
  {
    region: "us-central1",
    secrets: [clientSecret],
    timeoutSeconds: 120,
    maxInstances: 3,
  },
  async (req, res) => {
    if (!handlerPromise) {
      process.env.MERGEWISE_STORAGE = "firestore";
      process.env.GITHUB_CLIENT_SECRET = clientSecret.value();
      process.env.GITHUB_CLIENT_ID = clientId.value();
      process.env.APP_URL = appUrl.value();
      handlerPromise = import("./server.mjs")
        .then((module) => module.handler)
        .catch((error) => {
          handlerPromise = undefined;
          throw error;
        });
    }
    return (await handlerPromise)(req, res);
  },
);
