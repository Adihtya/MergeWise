# MergeWise security

MergeWise uses GitHub OAuth and server-managed sessions. There is no public administration or user-list endpoint. This document describes controls, tests and limits; it is not a guarantee against every attack or a third-party penetration-test certification.

## Public and authenticated routes

| Routes | Methods | Access |
| --- | --- | --- |
| Allowlisted frontend assets, `/health` | GET, HEAD | Public |
| `/search`, `/swoc`, `/swoc/issues`, `/insights`, `/repository-guide`, `/availability` | GET | Public repository data; GitHub quotas and sampling apply |
| `/issue` | POST | Public issue details; exact frontend Origin required |
| `/login`, `/callback` | GET | OAuth state, expiry and one-use consumption |
| `/session` | POST | Split-host sign-in only; one-use handoff plus matching verifier |
| `/me` | GET | Only the current session's account and profile; no OAuth token |
| `/profile`, `/linked` | POST | Signed-in session; exact frontend Origin required |
| `/detect` | GET | Signed-in session |
| `/logout` | POST | Revokes the supplied session; exact frontend Origin required |

Unknown paths return 404; unsupported methods return 405. Files such as `.env`, source code, SQLite databases and service-account credentials are not in the static allowlist or Hosting build. Firestore client rules deny all reads and writes; the backend service account performs authorized access.

## Hardening

- Authentication uses expiring sessions, secure HttpOnly cookies on HTTPS, OAuth state rotation/consumption, and a short-lived, one-use split-host handoff. Pending OAuth state expires after ten minutes. Account access always comes from the verified session, never a query parameter or a client-supplied account ID.
- POST bodies have byte limits, including 256 KiB for profile mutations, 12 KB for PR batches and 4 KB for issue details. Malformed JSON gets 400; oversized bodies get 413. URL length and Node HTTP header/request timeouts are bounded.
- Bookmarks require HTTPS GitHub issue URLs and valid bounded issue data. Technologies, preferences and developer profiles are validated. New bookmark sets are limited to 200 items. Existing unrelated profile fields remain preserved. Unsafe legacy bookmark links are ignored by the browser.
- A bounded in-memory limiter caps requests per connection-source address: 5,000 API requests/minute and 300 authentication requests/minute. Expensive routes allow 120 requests/account/minute or 300 guest requests/source-address/minute; profile mutations allow 120/account/minute. Throttled responses return 429 with Retry-After. Caller-supplied forwarding headers are not trusted. A proxy or shared network may group guests under one source address. These controls are per process and reset on restart.
- Both hosts send MIME-sniffing, framing, referrer and permissions protections, with HSTS on HTTPS. CSP blocks external scripts, plugins, framing and base-URL changes. Inline styles remain allowed because the existing UI uses them; inline scripts remain blocked.
- GitHub Markdown renders with HTML disabled; issue content is escaped. Unexpected server errors are sanitized instead of exposing upstream diagnostics.

## Verification

Run `npm test`, `npm run test:split`, and `npm run test:deployment`. The suite includes hostile route/method checks, malformed and oversized bodies, unsafe bookmark URLs, cross-account writes, cross-origin POSTs, bounded throttling, error disclosure, authentication/session replay, expired sessions, account synchronization and safe rendering. Security request floods run locally against disposable data, not production users.

Use `npm audit --omit=dev` to check the installed production dependency versions against published advisories. A clean dependency audit is one check, not proof of application security. Do not commit `.env`, service-account JSON, sessions, tokens or test database files.

## Remaining operational limits

Render Free and Firebase Spark retain their resource and quota limits. Application throttling is not a distributed firewall and cannot guarantee availability during a distributed attack. Keep dependencies updated, review provider access and logs, monitor GitHub/Firestore quotas, retain backups, and reassess edge protection before increasing traffic. Session bearer tokens in the split-host browser are kept in sessionStorage; preventing script injection remains essential. Protect the GitHub and hosting-owner accounts with two-factor authentication.

Report suspected vulnerabilities privately to the repository owner before publishing exploitable details. Use disposable accounts and local fixtures for destructive or high-volume tests.
