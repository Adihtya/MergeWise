> Historical Functions/Blaze preparation. The current free deployment plan is [FREE-HOSTING.md](FREE-HOSTING.md). Do not follow the secret-upload, Functions deployment or TTL instructions below for Spark.

# Firebase deployment preparation

The current application and storage suite passes 76 tests with Firestore selected against the real emulator. A separate emulator integration test also passes. No public deployment has been performed.

## Intended architecture

Use Firebase Hosting for the frontend, Cloud Functions for Firebase for HTTP backend routes, and Cloud Firestore for profiles, saved searches and sessions. Backend logs and deployments can be managed from Firebase. Keep GitHub OAuth secrets in Secret Manager.

## Integration checklist

- Extract the Node HTTP handler for a Functions entry point. Support parsed Firebase request bodies and the existing local request streams.
- Add a Firestore storage adapter. Profile and saved-search mutations need transactions to retain the existing conflict handling. Keep SQLite available for local development.
- Store sessions in a backend-only Firestore collection, enforcing expiry on every read. Firestore TTL should provide cleanup only.
- Use the __session cookie through Hosting, retaining HttpOnly, Secure, SameSite=Lax, OAuth state validation, session rotation and logout invalidation.
- Deny direct client access to profile and session collections. Backend authorization must enforce account ownership.
- Configure the public origin explicitly and bind GITHUB_CLIENT_SECRET as a runtime secret. Never publish .env files or SQLite files.
- Package Markdown, Lucide and highlighting assets and the shared modules. Verify static routes and CSP through Hosting.
- Account for per-instance caches and cooldowns when scaling backend instances.

The storage adapters, exported handler, Functions entry point, cookie integration, Firestore rules and index exemptions are implemented locally. The checklist above describes their required behavior and the release checks. Run node scripts/firebase-readiness.mjs for preliminary source checks. It intentionally fails until the production origin and project are set. This is not a complete deployment validator.

## Before cloud setup

Select the Firebase project, database location, Functions region and production hostname. Confirm applicable billing requirements before enabling services. Configure a separate production GitHub OAuth app with the final HTTPS origin and /callback path. Preserve the localhost OAuth app.

## Verification before launch

Test Hosting, Functions and Firestore together in the Emulator Suite. Run the complete existing suite and new storage-adapter tests. Verify two-session bookmark, profile and saved-search updates, conflict handling, session expiry, OAuth replay rejection and logout. Check guest/account separation, server-only data access, rate limits, issue details, insights and all static assets. Test real OAuth against the final Hosting origin after cloud setup.

Plan a deliberate local-data export/import if existing accounts should be migrated. Do not deploy the database file as an asset.

## References

- https://firebase.google.com/docs/hosting/functions
- https://firebase.google.com/docs/functions/get-started
- https://firebase.google.com/docs/functions/config-env
- https://firebase.google.com/docs/firestore/manage-data/transactions
- https://firebase.google.com/docs/hosting/manage-cache

## Implemented storage adapter

Set MERGEWISE_STORAGE=firestore to use Firestore. Local development defaults to SQLite. The cloud entry point selects Firestore explicitly and rejects SQLite inside a Cloud Run/Functions runtime. Profiles remain a single JSON document per GitHub account, including bookmarks, developer preferences and saved searches. Every mutation runs in a database transaction. Session records are stored separately using a hash of the random cookie identifier. Expiry is enforced before use, OAuth state consumption is transactional, and logout deletes the shared session.

Existing SQLite profile rows are preserved. Sessions now persist locally in a separate sessions table; previous in-memory logins require signing in again. Firebase Hosting uses the __session cookie, so old mw cookies are not accepted. Firestore profiles have an 800 KB application limit to leave headroom under document limits.

Run npm test for the application and storage contract suite. The Firestore contract double verifies adapter behavior but cannot establish SDK/emulator compatibility. Run npm run test:firestore against a Firestore emulator to test real transactions. It fails rather than connecting to production if FIRESTORE_EMULATOR_HOST is unset.

A Firebase Functions entry point and Hosting rewrite are supplied in firebase-entry.mjs and firebase.json. Select a real project only when ready to configure cloud resources. The initial region is us-central1 and maxInstances is 3; review location and quota requirements before deployment. Firestore rules deny all direct client reads and writes. The Admin SDK uses runtime identity, so configure IAM accordingly. Use a TTL policy on sessions.expiresAt for cleanup. Backend checks enforce until independently of TTL.

## Import existing accounts

Run node scripts/migrate-profiles.mjs mergewise.sqlite for a read-only dry run. It validates JSON and size without contacting Firebase. For an emulator import, set FIRESTORE_EMULATOR_HOST and GCLOUD_PROJECT and add --apply. A production import additionally requires --production. The importer creates missing profiles only and preserves existing cloud profiles. It never migrates session tokens. Take a local SQLite backup before a deliberate production migration.

## Remaining release checks

No cloud deployment has been performed. Production project selection, billing review, runtime secrets, OAuth credentials, TTL configuration, IAM review and live HTTPS OAuth testing remain required. Caches and rate-limit cooldowns are currently per instance. Concurrent backend instances can consume the same GitHub account quota, so production testing must evaluate that behavior.

## Verification performed locally

The real Firestore emulator passed the concurrent-update/session/rules test and the full 76-test application suite using MERGEWISE_STORAGE=firestore. The SQLite application suite passed before the final restart-persistence test was added; the three targeted storage tests, including restart persistence, also passed. The Firebase entry point imports successfully. The migration dry run validated one local profile without cloud writes. Production npm dependencies reported zero vulnerabilities. No cloud resources were deployed and live production OAuth remains unverified.

## Selected production project and OAuth setup

The selected project is `mergewise-307c7` (MergeWise). The intended origin is `https://mergewise-307c7.web.app`, with GitHub authorization callback `https://mergewise-307c7.web.app/callback`. Keep the localhost OAuth application separate. Create the production OAuth application at https://github.com/settings/applications/new and enter those exact URLs. Store its client ID and secret in the ignored `.env.production.local`; do not paste the secret into chat or commit it.

The proposed database and Functions region is `us-central1`. Database creation is pending explicit approval because the location is persistent and cloud services can incur billing. The Firestore API was disabled during project inspection. Do not deploy until billing, database location, API enablement and runtime permissions have been reviewed.

`GITHUB_CLIENT_ID` and `APP_URL` are public Functions parameters. `GITHUB_CLIENT_SECRET` is a bound Secret Manager secret; it must be uploaded with `firebase functions:secrets:set GITHUB_CLIENT_SECRET --project mergewise-307c7` using the secure prompt or a private input file. Never put the secret in shell command arguments. No production secret upload has been performed by this setup work.

## Isolated Functions package and emulator smoke test

Functions source is `.firebase-build/functions`, created by `node scripts/build-firebase.mjs`. Only allowlisted application modules, static assets and dependency manifests are copied. The root `.env`, production credential file and SQLite data are excluded. Production builds remove the emulator-only parameter files and dependency symlink. The configured Functions runtime is Node.js 22; the current local Functions emulator ran with installed Node.js 26, so this is not a production runtime validation.

For local testing, `.env.local` contains dummy `GITHUB_CLIENT_ID` and `APP_URL=http://127.0.0.1:5500`; `.secret.local` contains a dummy GitHub client secret. Both files are ignored. Build with `node scripts/build-firebase.mjs --emulator`, then run:

```sh
firebase emulators:exec --only hosting,functions,firestore --project demo-mergewise 'node scripts/firebase-smoke.mjs'
```

The installed CLI requires Java 25 for Firestore. On this machine set `JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk` and prepend `/opt/homebrew/opt/openjdk@25/bin` to PATH for that command. Hosting uses port 5500 to avoid a local service on port 5000.

The smoke test passed static asset delivery, Functions rewrites, guest authorization, GitHub redirect parameters, session cookie forwarding and invalid-state rejection. Backend responses use `Cache-Control: private, no-store` so Hosting preserves `Set-Cookie` without caching personalized content. This smoke test uses dummy OAuth credentials and does not perform GitHub token exchange or prove production OAuth works.

## Final cloud validation still required

After project resources and secrets are configured and deployment is explicitly authorized, verify real HTTPS login with @Adihtya, session persistence and logout, Secure cookie attributes, callback state/replay protection, two independent account sessions, and profile/bookmark/saved-search synchronization. Check production logs for errors without logging tokens or secrets. These production checks require a running deployed backend and have not been completed locally.

## Production configuration checkpoint

The production environment file has populated credential fields and the expected HTTPS origin. The ignored `.env.mergewise-307c7` contains only `GITHUB_CLIENT_ID` and `APP_URL`; the production build copies these public parameters into its isolated Functions source, and rejects unexpected keys. Emulator builds remove production parameters to prevent accidentally mixing environments.

The production secret upload was attempted securely via stdin, but Firebase rejected it because `mergewise-307c7` requires an upgrade to Blaze before Secret Manager can be enabled. No production secret was uploaded by that attempt. Enable billing manually at https://console.firebase.google.com/project/mergewise-307c7/usage/details before retrying setup. Database location approval and creation are still pending. No deployment has occurred.
