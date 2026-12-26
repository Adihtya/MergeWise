# Firebase Spark + Render Free

This is the current deployment plan. All configuration changes are local. Do not enable Blaze, deploy Cloud Functions, or use the older Functions configuration for this plan.

## Services and limits

- Firebase Spark Hosting serves the frontend.
- One default Cloud Firestore database stores profiles, bookmarks, saved searches and shared sessions. Keep the project on Spark. There are no direct browser database calls; rules deny them.
- Render Free runs the Node backend. `render.yaml` specifies `plan: free`, no paid disk/database and automatic deployments off. Importing a Blueprint still creates and deploys a service, so do not import it until deployment is authorized.
- Render sleeps after 15 minutes without inbound traffic; waking can take about a minute. Free instance hours, build minutes and bandwidth are limited. Use a free workspace and do not enable paid overages or paid resources. It is a hobby/demo hosting tier, not an uptime guarantee.
- Firestore Spark includes 1 GiB stored data, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day and 10 GiB/month outbound transfer. Limits can interrupt service. Background account refresh consumes reads; monitor usage, especially with many active tabs.
- Firestore TTL deletes require billing, so no TTL policy is configured. Expiry is enforced in the backend on every session lookup. Old unused sessions need occasional bounded manual cleanup, as described below.

References: https://render.com/docs/free and https://firebase.google.com/docs/firestore/quotas

## Backend setup (when deployment is authorized)

1. Create the default Firestore database in `mergewise-307c7` on Spark, Standard/Native mode. Confirm the region first; `us-central1` remains proposed, not approved. Keep deny-all client rules in `firestore.rules`. Do not enable TTL, PITR, backups or billing.
2. Create a dedicated Google Cloud service account for this backend in the same project, with the Cloud Datastore User role (`roles/datastore.user`). It does not need Owner/Editor. Generate a JSON key and store it privately. This is a backend credential: never put it in the frontend, repository, screenshots or chat.
3. On Render, select a free web service using the repository and these local changes once they are ready for publication. Build: `npm ci --omit=dev`; start: `node server.mjs`; health path `/health`. Node 22, host `0.0.0.0`; Render supplies PORT. The Blueprint disables automatic redeploys, but its initial creation deploys immediately.
4. Add a secret file named `firebase-admin.json` in Render. Paste the service-account JSON there; it is mounted at `/etc/secrets/firebase-admin.json`. Set `GOOGLE_APPLICATION_CREDENTIALS` to that path. No credential is copied into a build or Firebase Hosting.
5. Set `MERGEWISE_STORAGE=firestore`, `GCLOUD_PROJECT=mergewise-307c7`, `APP_URL=https://mergewise-307c7.web.app`, optional `BACKEND_URL=https://<actual-service>.onrender.com` (otherwise the backend uses Render’s supplied `RENDER_EXTERNAL_URL`), and the production `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as Render environment variables. The existing ignored production env file remains local; no automatic secret upload occurs.
6. Change the production GitHub OAuth app callback to `https://<actual-service>.onrender.com/callback`. Its homepage stays `https://mergewise-307c7.web.app`. The previous Firebase `/callback` URL no longer applies. Keep localhost OAuth credentials separate.

The actual Render hostname and service-account credential are not provisioned by local preparation. Do not assume `mergewise-api.onrender.com` is available.

## Build and deploy frontend (deployment is not yet authorized)

```sh
BACKEND_URL=https://<actual-service>.onrender.com npm run build:hosting
```

This creates `.firebase-build/hosting` and `.firebase-build/firebase.spark.json`. The generated Firebase config has no Functions and no backend rewrites. CSP permits the selected backend only. Static shared modules, icons and Markdown dependencies are copied locally; no backend files, SQLite data or env files are included. Root `firebase.json` blocks direct deployment and points to the generated config to avoid missing CSP configuration. Keep the generated directory ignored.

After deployment authorization, use the generated config explicitly:

```sh
firebase deploy --config .firebase-build/firebase.spark.json --project mergewise-307c7 --only hosting,firestore
```

Do not run this while changes must remain local. Use the same generated config for Hosting emulation. Local build example for tests:

```sh
BACKEND_URL=http://127.0.0.1:44182 node scripts/build-free.mjs --local
npm run test:split
```

## Login and sessions across domains

The frontend navigates to the backend for GitHub OAuth. GitHub returns to the backend callback. OAuth state stays in a Secure, HttpOnly, SameSite=Lax first-party backend cookie. The frontend generates a random verifier before navigation, saving it only in sessionStorage; its SHA-256 challenge is bound to the OAuth state. The callback returns a 60-second one-use handoff in the frontend URL fragment, not a GitHub access token. The frontend removes the fragment immediately and exchanges the handoff with its verifier for a session token. Consumption is transactional and rejects replay or a wrong verifier.

API requests use an Authorization bearer header with `credentials: omit` across origins, so blocked third-party cookies do not break account synchronization. GitHub tokens remain server-side. Session tokens are stored per frontend tab/session and expire after 24 hours. Reload keeps sign-in; independent browser contexts sign in independently. Closing a tab can require sign-in again. Logout invalidates that shared backend session and removes its browser token, without signing out other independent sessions. There is no wildcard CORS or credentialed cross-origin cookie access; mutations must have exactly APP_URL as Origin.

## Expired sessions without paid TTL

Run a dry run with a securely configured backend credential and explicit project:

```sh
GCLOUD_PROJECT=mergewise-307c7 node scripts/cleanup-sessions.mjs --production
```

Add `--apply` deliberately to delete at most 100 expired sessions per run. Repeat as needed within Spark delete quotas. No cron or paid scheduler is provisioned. Expired sessions are rejected even before cleanup. Emulator cleanup requires FIRESTORE_EMULATOR_HOST and does not require `--production`.

## Verification boundaries

Local test fixtures simulate GitHub token exchange and a fixture account; they do not claim a live @Adihtya login. Verify live OAuth, actual Firestore IAM access, HTTPS Secure cookies, Render cold-start behavior and two-device synchronization after deployment is approved. No Render service, cloud key, production database or Firebase release was created by this local task.

## Reproducible integrated local check

Install the Playwright Chromium test browser with `npx playwright install chromium` if it is missing. A custom `PLAYWRIGHT_BROWSERS_PATH` may be used to keep downloads in a temporary directory; pass the same value to test processes.

After the local Hosting build above, run Hosting and Firestore together (no Functions emulator):

```sh
firebase emulators:exec --config .firebase-build/firebase.spark.json --only hosting,firestore --project demo-mergewise 'npm run test:firestore && MERGEWISE_STORAGE=firestore GCLOUD_PROJECT=demo-mergewise SPLIT_FRONT_ORIGIN=http://127.0.0.1:5500 npm run test:split && MERGEWISE_STORAGE=firestore GCLOUD_PROJECT=demo-mergewise npm test'
npm run test:deployment
node scripts/firebase-readiness.mjs
```

The generated config lives inside `.firebase-build`, with its own copies of the rules and indexes and relative asset paths. This keeps all Firebase CLI paths within the generated project directory. Production builds accept HTTPS backend origins only; `--local` additionally permits HTTP loopback for tests.

The test account is `fixture-user`, not @Adihtya. Login is simulated before navigating to GitHub and all external GitHub browser navigation is blocked in this test. The fixture exercises the real callback/session exchange, two independent browser contexts, shared storage, CORS and frontend network code. Package tests inspect the generated files for accidentally included OAuth credentials and reject unsafe backend URLs. Emulator cleanup tests verify dry-run behavior, a 100-document delete limit and preservation of live sessions.

## Completed local verification

The integrated run passed on Node.js 22.24.0 with the real Hosting and Firestore emulators: 76 application/storage regression tests, two Firestore integration tests (including bounded cleanup), one split-origin browser scenario with two isolated sessions, and one deployment-package safety test. No failures remained. The split-origin scenario verifies one-use handoff consumption, wrong-verifier/replay rejection, denial of direct handoff bearer authentication, exact-origin CORS, cookie-free API authentication, profile/bookmark/saved-search synchronization, stale revisions, reload, independent logout and blocked session storage.

Hosting assets are copied from an explicit allowlist, with shared modules and vendor scripts added deliberately. The package safety check was rerun after that packaging change. Syntax checks, free-plan source checks and `git diff --check` also passed. These are local results with deterministic GitHub fixtures; production credentials, real @Adihtya OAuth and external Render/Firestore IAM connectivity are still unverified. Nothing was deployed, committed or pushed.

The live Render setup uses the protected `FIREBASE_SERVICE_ACCOUNT_JSON` environment variable, imported from an ignored local env file. The backend also supports `GOOGLE_APPLICATION_CREDENTIALS` with a mounted secret file as described above. The JSON credential must match `GCLOUD_PROJECT`. Do not configure a nonexistent credential-file path when using JSON.

## Transient login exchange recovery

The frontend retains the one-use handoff and verifier in sessionStorage for at most 60 seconds when a network request fails, allowing a reload to retry without putting the code back in the URL. Successful exchange, expiry, definitive rejection, new sign-in and logout clear pending data. A browser regression test intentionally aborts the first session exchange, reloads and verifies sign-in and independent logout. This addresses failed-request recovery; it does not establish the cause of the earlier in-app browser network error. Actual-account in-app browser, reload and logout verification must be completed when browser control is available.
