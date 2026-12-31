# Implementation notes

See the [project README](../README.md) for the current product overview and quick start.

Find open issues across public GitHub repositories and check how quickly a team responds, closes reports and merges pull requests.

## Run locally

Use Node 24 or newer. Run `npm ci` and `npm start`, then open http://localhost:4173. No account is needed for discovery. The server binds to loopback. Use the exact hostname configured in APP_URL for sign-in.

## Enable GitHub sign-in

1. Create a GitHub OAuth app at https://github.com/settings/applications/new with homepage http://localhost:4173 and callback http://localhost:4173/callback.
2. Copy .env.example to .env. Fill GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET locally. Keep .env private.
3. Restart the server with npm start and select Sign in with GitHub. No private repository scopes are requested.

On first sign-in MergeWise suggests up to five technologies. Existing accounts can click **Detect from GitHub** to replace their current selection. You can edit the result.

- Three slots prioritize primary languages from the latest 100 public repositories by push date, excluding forks. Frameworks fill the remaining slots, followed by additional languages. Each repository counts once per technology. Recent pushes break ties.
- MergeWise checks up to ten recent nonempty, unarchived public non-forks. It reads up to three small `package.json` or `requirements.txt` files per repository, including nested projects up to three directories deep. It recognizes tools such as React, Next.js, Express, Tailwind, Django, Flask and FastAPI. Other dependency formats and deeper folders are skipped.
- Detection results are cached for 30 minutes. The manifest scan has a ten-second budget and can return partial results if files are unavailable.

 Guest bookmarks, preferences and saved searches stay in this browser. Account preferences, saved searches and issue snapshots are stored separately in local SQLite with a browser copy. Sessions persist in SQLite locally and Firestore in production, and expire after a day.

## Developer profile

While signed in, select your username to open **Developer profile**. Choose up to five skills from GitHub suggestions or add your own. Leave the list empty to search across all technologies. Set good first issue and assignment preferences, issue type, date range and sorting. **Save profile** applies the settings to Discover and keeps the current keyword. Cancel or close to discard edits.

The saved profile is separate from the last search. Changing filters, resetting them, running a saved search or using Detect from GitHub leaves your saved choices intact. Select **Use profile** in Filters to restore them. Your profile and bookmarks are stored on this MergeWise server.

Three kinds of state stay separate:

- **Saved developer profile defaults** are used by For You and by **Use profile**. Editing and saving the profile updates these defaults.
- **Current Discover search** is the live keyword and filter form. It is remembered as the last Discover search on this device/account, but changing it never edits the saved developer profile.
- **Saved searches** store a named snapshot of Discover settings. Running, renaming or deleting one never edits the saved developer profile or bookmarks.

## Saved searches

Select **Searches** under **More tools** to save the current Discover search. A saved search stores the keyword, selected technologies, issue type, date posted, sort order, Good first issue, Unassigned only, Low competition and maintainer-responsiveness limits. It does not store loaded results, transient expansion state or issue snapshots. Up to 25 searches can be saved with names up to 60 characters; names are trimmed and matched case-insensitively, so empty or duplicate names are rejected.

Select **Run** to restore all stored settings and perform a fresh search. Discover shows the active saved search in a banner. If current filters are changed later the banner marks the search as modified and offers **Run saved search** to restore the snapshot again. Older or unavailable settings are normalized and listed when the search runs or loads. Low competition is turned off with an explanation for guests because it requires GitHub-backed checks. Rename and Delete are available for every saved search; Delete requires confirmation.

Storage depends on account state:

- **Guests** keep saved searches in this browser only, alongside guest bookmarks and last search preferences. They survive reloads in the same browser but not clearing site storage or using another browser.
- **Signed-in users** store saved searches in their MergeWise account on this server and can see them from other sessions connected to the same server. A browser cache is kept under the signed-in account key so the list is available briefly while reconnecting.
- Guest searches are never merged into an account automatically, and an account's saved searches never overwrite guest data in the same browser. To move a guest search into an account, sign in, recreate it with **Save current search** and delete the guest copy if desired.

Saved searches use an optimistic revision per account. Creating, renaming or deleting a search sends the revision the page last loaded. If another session changed saved searches first, the server rejects the stale change with a conflict message, reloads the latest list and keeps the name in the form so it can be retried without a silent overwrite. Duplicate names, the 25-search limit, invalid settings, expired sessions and offline failures show visible errors instead of changing the local list.

Stored profiles from older versions are preserved: saved searches and their revision are optional additions in the existing profile JSON record. Older or malformed search entries are skipped or normalized with a notice, while existing bookmarks, skills, last Discover preferences and developer profile defaults remain intact. If browser storage is blocked, guest searches still work for the current tab with a warning that they will not persist. Running a saved search uses the normal search cache and rate-limit handling.

## Account synchronization

Sign in with the same GitHub account on browsers connected to the same MergeWise server. Visible tabs check for bookmark, developer profile and saved-search changes on focus and every 15 seconds. Checks pause while a dialog is open. For You updates automatically. Discover keeps your current search until you choose **Use profile** or run a saved search. While you are editing, renaming, deleting or loading saved searches, background refreshes do not replace the list under you; the next refresh reconciles when the interaction finishes.

Bookmark changes apply to individual issue URLs. Saving a search cannot replace your bookmarks or developer profile. Search settings are updated independently from the saved developer profile. If another session changes the profile while you edit it, MergeWise rejects the outdated save. Saved search conflicts are handled by revision as described above. Reload and reapply profile edits to the latest profile.

## For You

Sign in and open **For You** to see recommendations based on your saved developer profile. If you haven't saved one yet, choose **Set up profile**. The feed uses the saved skills, issue type, date range, good first issue and assignment settings. Temporary Discover filters and keywords are excluded. Choose **Edit profile** to update the recommendations.

Production feeds search the shared index and return ten cards per page. For You ranks each page by matching skills, contribution preferences and repository variety. Similar matches have a stable user/day ordering. Earlier cards stay in place when another page is loaded. Framework matches use indexed title/body text, while language matches use repository primary language.

## Discovery and insights

- Select up to five technologies. Common languages match the repository language, while frameworks and custom terms search issue titles and descriptions. Results combine any selected technology with the keyword and active filters. Defaults require the good first issue label and no assignee. Reset clears all filters.
- Click a title to preview up to 6,000 characters. Select **Insights** on a card or inside the preview to open the repository dashboard. Open GitHub for current status, linked PRs and full discussion. Unassigned does not guarantee unclaimed. Saved issues are snapshots.
- Repository insights show stars, primary language, open issues and recent activity when GitHub supplies them. The open issue count is GitHub's repository count and also includes open pull requests. The dashboard also shows medians for first team reply, issue closure, first PR review and PR merge time, each with its sample size. It shows the external contributor PR merge rate with merged/total counts and the overall number of merged closed PRs in the sample with the closed-PR sample size.
- GitHub search is cached for 90 seconds and limited to 1,000 results per technology. Insights are cached for 30 minutes and a full dashboard can use up to 13 requests per repository (two lists, repository metadata, up to five issue-comment requests and up to five PR-review requests). Maintainer-responsiveness filters request only the selected metrics. Guest GitHub app requests share upstream limits.
- Issue closure uses non-PR entries among the 100 most recently updated closed issues and PRs. Merge time uses merged entries among 50 recently updated closed PRs. Open work is excluded. A closed issue may have been declined, closed as duplicate or closed without a fix, so closure time is not a guarantee of resolution.
- First team reply and first PR review sample up to five external reports and five external PRs from those sets. Only the first 100 comments or reviews per item are examined. Reviews that are pending or have no submission time are excluded, and the earliest qualifying team event is used even when GitHub returns events out of order. Missing or invalid dates and failed per-item requests are excluded and mark the dashboard as partial. Team membership is approximated from GitHub owner, member and collaborator associations and is not an authoritative roster. Fewer than three observations yield insufficient data, separate from zero and from unavailable data. Historical medians describe only the recent sample and cannot predict a particular issue or review.

## Code blocks in issue previews

Issue Markdown is rendered with HTML disabled and unsafe links remain filtered. Fenced code blocks with a recognized language are syntax-highlighted locally with `@speed-highlight/core` (CC0, copied to `public/highlight.js`; no external requests) and work with the existing Content Security Policy. Supported aliases include JavaScript/TypeScript, Python, Bash, JSON, CSS, HTML/XML, Go, Rust, Java, C/C++, SQL, YAML, TOML, Markdown, Diff, Dockerfile, Makefile, Lua, Perl, HTTP, INI, CSV, Git, log, regular expressions and assembly. Unknown or omitted language labels render as readable plain text, keeping the requested label when one was supplied.

Every fenced or indented code block has a language header and an accessible **Copy** button. Copy writes the original source, preserving indentation, blank lines, special characters and trailing line breaks, and reports success or failure visibly and through a live status region. It uses the Clipboard API when available and falls back to a temporary selection inside the open dialog. Clipboard permissions or browser policy can make both methods fail; in that case select the code and copy it manually. The highlighter is a lightweight tokenizer rather than a parser, so highlighting is approximate. Inline code is not highlighted or given a Copy button. Issue previews are limited to the first 6,000 characters, so code beyond that limit is not shown or copied.

## Linked pull requests

Signed-in users see open linked pull requests in Discover, For You and Saved. Select the count to preview up to five PR titles and GitHub links, including drafts. MergeWise checks GitHub’s GraphQL `closedByPullRequestsReferences` field for manual links and closing references. Ordinary mentions and closed PRs are excluded.

Checks run after search in batches of up to 40 issues, with a two-minute cache. Failed checks display **Linked PRs unavailable**. An issue with no open linked PRs may still have someone working on it. Check discussion on GitHub before starting work.

## Comment-based claims

Signed-in users can see two signals in Discover, For You and Saved. **Possible claim** indicates a contributor volunteered to take the issue or reported starting work. **Interest expressed** indicates a request to work on it. Select the badge to see contributors, timestamps and links to the original comments.

MergeWise checks the latest 20 comments for each issue, considering only the past 30 days. It looks for English phrases and commands such as `/claim`, skips bot accounts and minimized comments, and clears an earlier signal when the same person explicitly withdraws. Checks share the linked PR request and cache. These signals can miss work or misinterpret intent. Verify availability with the project before starting.

## Low competition

Sign in and select **Low competition** in Discover, or save it in your developer profile for For You. The filter requires an unassigned issue, zero open linked PRs and no recent claim or interest signals. It works independently of the **Unassigned only** checkbox and leaves Saved unchanged.

The summary counts the issues loaded so far. Pending and unavailable checks stay hidden from results. Select **Retry checks** to recheck unavailable issues or **Load more** to search another page. A match can still have contributors working privately or without posting a comment.

## External contributor merge rate

Open **Insights** on an issue to see how many closed pull requests from outside contributors were merged. MergeWise uses up to 50 closed PRs ordered by most recent update, including closed drafts. Each PR counts once. Open PRs do not count. A percentage appears only with at least three qualifying PRs.

The estimate includes human authors with GitHub associations NONE, FIRST_TIMER, FIRST_TIME_CONTRIBUTOR or CONTRIBUTOR. It excludes owners, members, collaborators, bots and unclassified authors. Association is GitHub's approximation of repository membership and is not authoritative. Each eligible closed PR contributes once to the numerator and denominator; repeat contributors are not deduplicated. The sample can include PRs closed as duplicates or withdrawn and is limited to the most recently updated closed PRs, so it describes that sample and cannot predict your own outcome.

## Maintainer responsiveness

Choose a maximum median time for first team reply, first PR review or PR merge in Discover. Save limits in your profile to apply them to For You. Each selected metric must meet its limit with at least three observations. The summary separates insufficient samples, unavailable data and medians above your limit. Saved bookmarks remain visible.

MergeWise starts with five distinct repositories from the loaded issues. Select **Check next 5 repositories** to expand coverage. The filters use the same samples as Repository Insights; unrequested metrics are omitted rather than reported as zero. Combined checks may take several seconds per repository. Historical medians do not guarantee a response.

## GitHub rate limits

MergeWise queues GitHub REST requests per account. Guests share a queue. When a primary quota runs out, the affected resource waits for GitHub’s reset time. Secondary limits pause requests for the whole account. MergeWise respects Retry-After and otherwise starts with a one-minute wait, doubling it on repeated secondary limits up to 15 minutes.

Cached results stay available. If GitHub throttles part of a multi-skill search, the feed keeps available results and displays a countdown. Select **Retry** after the countdown to request the missing results. Cooldowns are held in memory and clear on restart.

## Accessibility and mobile use

MergeWise is usable from narrow mobile widths through desktop sizes in light and dark themes. The header wraps navigation controls on small screens without horizontal scrolling, touch controls have larger targets, long titles and saved-search names wrap safely, and dialogs fit within the viewport with internal scrolling. Dialogs and the mobile filters panel keep their close controls reachable, move focus into the opened surface, return focus when closed and support Escape.

Interactive controls have visible keyboard focus outlines and context-specific accessible names where the visible text would otherwise repeat across cards. Status and error messages are announced through live regions, while loading results, rate-limit countdowns, filter state, navigation state and the theme toggle expose their state to assistive technology. Unsafe issue or error text is rendered as text rather than markup.

## Tests

Run `npx playwright install chromium --only-shell` then `npm test`. Browser tests start local servers and intercept GitHub-facing data with deterministic fixtures. Coverage includes saved-search validation, guest persistence across reloads, malformed and older stored data, unavailable storage, unsafe names, full filter restoration and fresh searches, active/modified banners, rename and confirmed delete, guest/account separation, profile-default isolation, offline and expired-session feedback, stale conflicts, 25-search limits, profile preservation through the saved-search API, and two isolated signed-in browser sessions. Accessibility and responsive coverage checks narrow and desktop layouts for overflow, wrapped navigation, touch targets, visible keyboard focus, responsive header order, theme state, mobile filter focus and Escape handling, dialog accessible names, focus placement and return, internal scrolling with reachable close controls, contextual control labels, live rate-limit announcements and safe error recovery. Existing repository-insights and code-highlighting tests remain part of the suite. Verify live OAuth separately with your own app credentials; tests do not require live GitHub access.

## Discovery star minimum

Issue discovery checks each result's repository and includes only repositories with at least 2,000 stars outside the SWOC catalog. Signed-in searches batch these checks through GitHub GraphQL. Guest searches use REST requests, which can be slower and consume more rate-limit quota. Repositories whose star counts cannot be checked are omitted, and partial results are indicated. Pagination applies before the star check, so a page can have few or no qualifying results even when later pages have matches.

## Recommendation explanations

MergeWise provides detailed explanations for why an issue is recommended to you in the **For You** feed. Select **Why this issue?** on any recommendation card to see:

- **Skill match explanations**: How your saved skills match the repository's primary language and keywords in the issue description.
- **Contribution preferences**: How the issue satisfies your saved preferences for issue type, age, and difficulty labels.
- **Issue availability**: Real-time signals from linked pull requests and contributor comments indicating if the issue is already being worked on.
- **Repository insights**: Historical metrics for maintainer responsiveness, including first response times and external contributor acceptance rates.
- **Personalized summary**: A concise, natural-language overview of the recommendation based on verified data.

Explanations are generated dynamically and use cached GitHub data whenever possible to respect API rate limits. Insights for new repositories are loaded lazily when you request an explanation.

## Quick Wins

Quick Wins identifies issues that appear approachable for beginners based on evidence already available in MergeWise. When you click **Quick Wins** in the Discover sidebar, MergeWise filters issues using the following beginner-friendly signals:

- **Labeled "good first issue"**: The issue has the `good first issue` label.
- **Unassigned**: The issue has no assignee (`assigned: 0`).
- **No open linked pull requests**: No open PRs are linked to the issue (checked via GitHub GraphQL).
- **No recent contributor claims**: No comments indicating a contributor is working on it or has expressed interest (checked in the latest 20 comments from the past 30 days).
- **Skill matches** (optional): If you have a saved developer profile, issues matching your selected skills appear first.

**Design decisions and limitations:**

- The selection method is deterministic and based on confirmed signals only. Missing, pending, or failed GitHub checks are treated as unknown and do not count as favorable evidence.
- Issues with existing assignees, open linked PRs, or recent claim signals are excluded from Quick Wins.
- Repository historical metrics (first response times, external contributor merge rates) are **not** used to guarantee an issue will be easy or reviewed—these are shown separately in Repository Insights if requested.
- If recommendation explanations are already implemented (as of Phase 2), each Quick Wins result includes a "Why this issue?" control that transparently shows matching skills and contribution preferences.

**How to use:**

1. Open **Discover** and click **Quick Wins** in the sidebar.
2. MergeWise immediately filters and ranks issues that match the beginner-friendly criteria above.
3. Each card includes a **[Why this issue?]** button that expands an explanation showing skill matches, preference signals, and availability status.
4. Use **Low competition** and **Maintainer responsiveness** filters in the sidebar for additional narrowing.
5. Save interesting issues with the bookmark button; your selections and profile are remembered across sessions.

**Integration:** Quick Wins reuses existing filters (Good first issue, Unassigned only, Low competition), Linked PR and comment-based claim detection, recommendation explanations (when available), and repository insights data. It does not introduce new API calls for the initial view; repository insights are loaded lazily when users open an explanation.



## Free deployment preparation

The current plan uses **Firebase Spark Hosting + Firestore** and a **Render Free Node backend**, with no Firebase Cloud Functions or Blaze billing. Configuration is prepared locally; nothing is deployed. See [the free hosting guide](docs/FREE-HOSTING.md) for setup, quotas, secrets, the changed production OAuth callback, session behavior and test commands.

Build Hosting with `BACKEND_URL=https://<actual-service>.onrender.com npm run build:hosting`. Use the generated `.firebase-build/firebase.spark.json` configuration only after deployment is approved. `render.yaml` selects free compute and disables automatic redeploys. The production backend hostname, Firestore database region and dedicated service-account credential still require setup. Never publish credentials.

The split-origin flow avoids third-party cookies with a verifier-bound, one-use OAuth handoff and a per-tab session token. GitHub tokens stay in the backend. Firestore keeps shared account data and sessions; Spark does not support paid TTL deletes, so session expiry is enforced in code and a bounded manual cleanup script is provided.

Run `npm test` for existing application/storage coverage. Build the local test frontend with `BACKEND_URL=http://127.0.0.1:44182 node scripts/build-free.mjs --local`, then run `npm run test:split` for two-origin OAuth, CORS and browser synchronization tests. These use fixture GitHub data, not a live account. `npm run test:firestore` requires the real Firestore emulator.

The earlier [Firebase Functions preparation notes](docs/FIREBASE.md) are historical and are not the active free deployment instructions.

## SWOC

The SWOC navbar tab follows Quick Wins and includes 194 repositories from the official [SWoC Season 7 project list](https://www.swoc.in/projects), recorded in `data/swoc.json` with its source, season and snapshot date. Browse the directory or select a repository for paginated latest open issues. This program-specific list is not subject to Discover's 2,000-star threshold. Requests search one allowlisted repository at a time and reuse GitHub caching and rate-limit handling.

“Unassigned · no comments” is an observable filter, not a guarantee that work is untouched. Signed-in users can choose Low competition to additionally check linked PRs and recent claim signals using the existing availability checks. Unknown signals remain excluded. SWOC controls do not change Discover preferences or developer profile defaults. Existing issue details, bookmarks and repository insights are reused.

Run `npm run update:swoc` deliberately to refresh from the official site's embedded project data; it does not execute website JavaScript and preserves the snapshot on malformed or empty responses. The list is a dated snapshot rather than an automatically verified live participation guarantee. `swoc.test.mjs` covers repository validation, pagination, guest restrictions and mobile/desktop navigation with fixture GitHub data.

SWOC now opens a combined issue feed immediately, without a repository picker. It loads bounded batches of official repository searches as you paginate and sorts the loaded issues newest first, reusing the normal cards, bookmarks, details and insights. This avoids querying all 194 repositories on every click. The newest ordering applies to loaded results; additional project batches arrive through Load more.

SWOC shares Discover’s technology chips, custom technologies, keyword search, issue type, age, Good first issue, Unassigned, Low competition, maintainer response/review/merge limits and sorting. Its temporary filter state is separate from Discover’s filters and does not save developer profile defaults. Technology choices are combined as OR searches while every query retains the official repository allowlist. Frameworks match issue text and languages match GitHub repository language, just as in Discover. Maintainer and competition checks are applied to loaded issue candidates; missing signals do not imply availability.

## Loading performance

The first SWOC page uses two repository/technology query batches with ten issues each (up to 20 cards), instead of four batches with twenty issues each. Load more continues across the full official list. Quick technology/filter changes are debounced for 180 ms; newer searches abort superseded browser fetches, and the SWOC backend stops issuing subsequent batches when the response connection has closed. Avatar images are lazy-loaded, syntax highlighting is imported only when needed, and initial issue loading no longer waits for first-account technology detection.

`npm run build:icons` regenerates the committed, license-preserving Lucide subset from UI icon names. The generated bundle is about 13 KB instead of the original 531 KB all-icon bundle; production Hosting and the local server use that same file. Hosting builds also preconnect to the backend origin. Render Free idle cold starts and GitHub rate limits still apply; no keep-alive pings or paid services are provisioned.

### Shared public feeds and personalized ranking

Discover and SWOC share a bounded, process-local cache of server-built public issue searches. Identical searches across accounts coalesce into one GitHub request; public star metadata is also reused. Account profiles, sessions, bookmarks, saved searches, private issue endpoints and analytics remain outside this shared cache. Responses retain `private, no-store` browser headers. Search dates use day boundaries for stable cache keys.

Public entries are fresh for five minutes. For up to thirty minutes, stale entries can display immediately while a single background refresh runs; the UI warns that availability may have changed. Failed refreshes back off for thirty seconds. Cold failures are not retained across accounts. The cache holds at most 128 entries, bounds upstream concurrency to four and queued tasks to 1,024, and disappears on restart. Distinct queries still consume GitHub quota; there is no unlimited-throughput guarantee.

For You ranks each page locally using that user's matching skills and contribution preferences, diversifies repositories within relevance tiers, and uses a stable user/day tie-break among similar candidates. Public caching does not share a personalized order or reserve issues. Strong matches can overlap across users. Loading more preserves earlier cards; low-competition and responsiveness checks retain their existing safeguards.

`public-cache.test.mjs` exercises 200 independent signed-in HTTP sessions, cold/warm coalescing, account isolation, bounded upstream work, stale refresh failures, expiry, clone isolation, and ranking. These tests use local SQLite and simulated GitHub, not 200 real GitHub accounts or a production capacity certification. Production Firestore latency, GitHub quotas, diverse uncached queries and Render Free cold starts remain practical limits. No paid resources or recurring keep-awake traffic are added.

### Search index on the free deployment

Production Discover and SWOC searches run against `data/issue-index.json`, a public snapshot shipped with the backend. The initial snapshot covers 205 repositories and 2,557 open issues, with one repository unavailable during collection. Discover requires at least 2,000 stars and excludes SWOC repositories. SWOC uses the official allowlist. Keyword, technology, labels, assignment, age, sorting and pagination run in memory across the indexed rows. The snapshot samples up to 50 recently updated issue/PR records per repository and excludes PRs. It is not an exhaustive GitHub mirror. Bodies are limited to 1,500 characters for indexing. Details continue to fetch the full issue separately.

The backend refreshes one indexed repository every 30 seconds while running. Each refresh replaces its issue sample, removes observed closed issues and rechecks repository visibility, archive status, language and stars. Failed refreshes retain the previous sample. The displayed timestamp conservatively identifies the bundled snapshot. Runtime updates are memory-only and reset to that snapshot after restart. Rebuild it with `node --env-file=.env.render.local scripts/build-issue-index.mjs`, test, commit and redeploy to advance the durable snapshot. Failed initial repositories require a rebuild to join the refresh rotation. No Firestore collection, worker or paid service is added. Render Free sleep still affects startup and pauses refreshes. Low-competition verification and maintainer analytics continue to use live GitHub data and remain subject to quotas.

Public index persistence now uses the server-only `publicIssueIndex` Firestore collection, with one document per repository. Startup loads it once and retains newer persisted refreshes over bundled records. Missing or older records are seeded in batches of 25. A successful refresh is persisted before replacing the in-memory row. Search requests read the in-memory index and perform no Firestore index reads. At a 30-second interval the refresh loop writes at most 2,880 repository documents daily. Startup reads scale with the repository count and are additional to account usage. Database failures fall back to the bundled snapshot and log an error. Current expanded coverage is 264 repositories and 3,488 sampled issues. Discover still applies the 2,000-star gate. Two initially unavailable repositories require a later snapshot rebuild.

Indexed full searches return ten cards per page to reduce burst-response bandwidth. Pagination scans the complete indexed sample and exposes more pages when available.

Balanced refreshes now interleave recent issues, good-first-issue issues and help-wanted issues, deduplicating across buckets and retaining at most 75 issues per repository. Each refresh uses up to four GitHub REST reads including repository metadata, with one repository refreshed every 30 seconds. The bundled balanced snapshot contains 4,568 issues across 264 repositories. Cards show the repository sample's check timestamp. Opening an indexed issue performs a separate current availability check, cached for at most 30 seconds per account and issue. Closed/assigned changes are highlighted. Signed-in PR/claim checks remain independent, and unavailable checks never imply that work is unclaimed. Delayed responses cannot overwrite a newer issue dialog. Availability checks are observational and do not reserve issues.
