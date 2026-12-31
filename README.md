<p align="center">
  <img src="docs/assets/mergewise-header.svg" alt="MergeWise M/W monogram — Find issues worth your time." width="100%" />
</p>

<p align="center">
  <strong>Find your next open-source contribution with more confidence.</strong><br />
  Discover GitHub issues that fit your skills, check availability signals,<br />
  and understand how repositories review contributions.
</p>

<p align="center">
  <a href="https://mergewise-307c7.web.app/"><img alt="Try MergeWise" src="https://img.shields.io/badge/TRY_MERGEWISE-08795C?style=for-the-badge&amp;logo=github&amp;logoColor=white" /></a>
  <a href="#quick-start"><img alt="Run locally" src="https://img.shields.io/badge/RUN_LOCALLY-173D31?style=for-the-badge&amp;logo=nodedotjs&amp;logoColor=9CE5C3" /></a>
  <a href="https://github.com/Adihtya/MergeWise/issues"><img alt="Share feedback" src="https://img.shields.io/badge/SHARE_FEEDBACK-173D31?style=for-the-badge&amp;logo=github&amp;logoColor=9CE5C3" /></a>
</p>

<p align="center">
  <a href="#why-mergewise">Why MergeWise</a> ·
  <a href="#what-you-can-do">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#under-the-hood">Tech stack</a>
</p>

---

## Why MergeWise?

Choosing an issue takes more than finding the right label. MergeWise brings three useful questions into one place.

| | Your question | How MergeWise helps |
| :---: | --- | --- |
| 🧩 | **Can I work on this?** | Match issues to your technologies and contribution preferences. |
| 🔎 | **Is someone already working on it?** | Check assignments, linked pull requests and comment-based claim signals. |
| 📈 | **How does this team review contributions?** | Explore historical response, review and merge times with sample sizes. |

## What you can do

| Feature | What it brings |
| --- | --- |
| **Discover** | Search indexed public issues with technology, keyword, label, assignment, date and responsiveness filters. |
| **For You** | Get personalized rankings from your editable developer profile, with explanations of matching signals. |
| **Quick Wins** | Look for unassigned good-first-issue candidates with no detected open PRs or claim signals. |
| **SWOC** | Explore issues from the official SWOC project list using the same search filters. |
| **Repository insights** | Compare response, review and merge medians, plus outside-contributor acceptance rates. |
| **Freshness checks** | See “Last checked” timestamps and recheck availability when opening an indexed issue. |
| **Your workspace** | Bookmark issues, save searches and sync account preferences across sessions. |
| **Comfortable reading** | Read Markdown previews with code highlighting, copy controls, light/dark themes and responsive layouts. |

> **A useful signal is a starting point.** Unassigned issues may still be claimed. Historical metrics describe sampled activity, and unavailable data is shown explicitly.

## How it works

**1. Choose your skills** → **2. Find an issue** → **3. Check the opportunity** → **4. Save your next contribution**

Start with Discover or SWOC. Sign in with GitHub to edit your profile, open **For You** under **More tools**, and sync your saved opportunities. Open an issue to review its details, current availability and repository insights before heading to GitHub.

### Shared data, personal recommendations

Searches run against a shared public issue index. Each user's saved skills and preferences drive their personalized ranking. Balanced collection includes recent, good-first-issue and help-wanted issues, with duplicates removed.

- **Discover** shows issues from repositories with at least 2,000 stars and excludes SWOC projects. **SWOC** follows its official repository allowlist.
- **Firestore** preserves index refreshes across restarts. Search requests read the backend's in-memory index.
- **Coverage is sampled**, with up to 75 collected issues per repository and ten cards per page. Freshness and coverage are visible in the app.
- **Live checks** can reuse results for up to 30 seconds. GitHub quotas and free-host cold starts can affect availability and loading.

## Quick start

Use **Node.js 24 or newer**.

```bash
git clone https://github.com/Adihtya/MergeWise.git
cd MergeWise
npm ci
cp .env.example .env
npm start
```

Open **[localhost:4173](http://localhost:4173)**. Local development uses SQLite by default. The deployed app uses the persistent shared index and Firestore.

<details>
<summary><strong>Enable GitHub sign-in locally</strong></summary>

Create a [GitHub OAuth app](https://github.com/settings/applications/new) with these values.

| Setting | Value |
| --- | --- |
| Homepage URL | `http://localhost:4173` |
| Authorization callback URL | `http://localhost:4173/callback` |

Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to your local `.env`, then restart the server. Use the same hostname as `APP_URL`. The login flow requests no private-repository scopes. Keep credentials and service-account keys out of version control.

</details>

## Under the hood

<p>
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-173D31?style=flat-square&amp;logo=javascript&amp;logoColor=F7DF1E" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-173D31?style=flat-square&amp;logo=nodedotjs&amp;logoColor=9CE5C3" />
  <img alt="Firestore" src="https://img.shields.io/badge/Firestore-173D31?style=flat-square&amp;logo=firebase&amp;logoColor=FFCA28" />
  <img alt="GitHub API" src="https://img.shields.io/badge/GitHub_API-173D31?style=flat-square&amp;logo=github&amp;logoColor=white" />
  <img alt="Firebase Hosting" src="https://img.shields.io/badge/Firebase_Hosting-173D31?style=flat-square&amp;logo=firebase&amp;logoColor=FFCA28" />
  <img alt="Render" src="https://img.shields.io/badge/Render-173D31?style=flat-square&amp;logo=render&amp;logoColor=white" />
</p>

HTML, CSS and JavaScript power the frontend. Node.js handles the API, GitHub OAuth and public issue indexing. SQLite supports local development, Firestore stores deployed account data and the index, and Playwright covers browser workflows. Deployment uses **Firebase Spark Hosting + Render Free**.

## Development

```bash
npm test                 # Browser, API, storage, indexing and ranking checks
npm run test:deployment  # Free-hosting package and credential exclusion checks
```

Install the test browser once with `npx playwright install chromium`.

| Guide | Contents |
| --- | --- |
| [Free hosting](docs/FREE-HOSTING.md) | Firebase Hosting, Render and production configuration |
| [Firebase setup](docs/FIREBASE.md) | Firestore, credentials and migration tooling |
| [Implementation notes](docs/IMPLEMENTATION.md) | Profiles, synchronization, analytics and indexing details |

Found a bug or have an idea? [Open an issue](https://github.com/Adihtya/MergeWise/issues). For a code contribution, keep changes focused, add relevant coverage and explain the behavior in your pull request.

---

<p align="center">
  <strong>Less searching. More contributing.</strong><br />
  <a href="https://mergewise-307c7.web.app/">Find your next issue with MergeWise →</a>
</p>

### Contribution tracking

Personalization feedback controls have been removed. Existing feedback no longer changes the For You feed.

Bookmark an issue to track **Interested**, **Working on it** or **PR submitted**, with an optional GitHub PR URL. These are self-reported states. Guests save this data in their browser. Signed-in accounts sync per-issue records, preserving bookmarks, saved searches and developer defaults. Stale updates are rejected. Up to 500 issue records are retained per account/browser.

Search understands a small explicit synonym dictionary, including frontend, React and documentation, using whole-word matches. Matching reasons appear on cards. Default keyword search prioritizes title matches, while explicit update/comment sorting remains available. Issue details now offer a lazily loaded **Contribution guide & setup** section with repository README, contributing guidelines, code of conduct and an escaped setup excerpt where detectable. Instructions are displayed for review and never executed by MergeWise. Mobile controls have larger touch targets and visible keyboard focus.

Linked PR detection combines GitHub closing relationships with PR references from the latest 50 cross-reference events. Ordinary issue mentions, merged and closed PRs are excluded. Referenced PRs are marked separately because they may be related work rather than a fix. Partial or inaccessible activity is never treated as a verified zero; positive partial counts are shown as “At least.” Checks remain batched and cached for two minutes.
