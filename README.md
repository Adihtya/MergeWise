# MergeWise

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

 Guest bookmarks and preferences stay in this browser. Account preferences and issue snapshots are stored separately in local SQLite with a browser copy. Sessions are held in memory and expire after a day or a restart.

## Developer profile

While signed in, select your username to open **Developer profile**. Choose up to five skills from GitHub suggestions or add your own. Leave the list empty to search across all technologies. Set good first issue and assignment preferences, issue type, date range and sorting. **Save profile** applies the settings to Discover and keeps the current keyword. Cancel or close to discard edits.

The saved profile is separate from the last search. Changing filters, resetting them or running Detect from GitHub leaves your saved choices intact. Select **Use profile** in Filters to restore them. Your profile and bookmarks are stored on this MergeWise server.

## Account synchronization

Sign in with the same GitHub account on browsers connected to the same MergeWise server. Visible tabs check for bookmark and developer profile changes on focus and every 15 seconds. Checks pause while a dialog is open. For You updates automatically. Discover keeps your current search until you choose **Use profile**.

Bookmark changes apply to individual issue URLs. Saving a search cannot replace your bookmarks or developer profile. If another session changes the profile while you edit it, MergeWise rejects the outdated save. Reload and reapply your edits to the latest profile.

## For You

Sign in and open **For You** to see recommendations based on your saved developer profile. If you haven't saved one yet, choose **Set up profile**. The feed uses the saved skills, issue type, date range, good first issue and assignment settings. Temporary Discover filters and keywords are excluded. Choose **Edit profile** to update the recommendations.

Each page combines up to 20 results per skill. Issues matching more skills appear first, with the profile sort order breaking ties. Each card lists the matching skills. Language matches refer to the repository's primary language, and framework matches come from the issue title or body. Loading another page merges repeated issues and their matching skills without moving earlier cards. With no skills selected, the feed applies only contribution preferences and sorting.

## Discovery and insights

- Select up to five technologies. Common languages match the repository language, while frameworks and custom terms search issue titles and descriptions. Results combine any selected technology with the keyword and active filters. Defaults require the good first issue label and no assignee. Reset clears all filters.
- Click a title to preview up to 6,000 characters. Open GitHub for current status, linked PRs and full discussion. Unassigned does not guarantee unclaimed. Saved issues are snapshots.
- GitHub search is cached for 90 seconds and limited to 1,000 results per technology. Insights are cached for 30 minutes and can use up to 12 requests per repository. Guest limits are shared by IP.
- Closure uses non-PR entries among the 100 most recently updated closed issues and PRs. Merge time uses merged entries among 50 recently updated closed PRs. Open work is excluded. A closed issue may have been declined.
- First replies and formal reviews sample up to five external reports and five external PRs from those sets. Only the first 100 comments or reviews per item are examined. Team membership is approximated from GitHub owner, member and collaborator associations. Missing responses are excluded. Fewer than three observations yield insufficient data. Historical medians cannot predict a particular review.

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

The estimate includes human authors with GitHub associations NONE, FIRST_TIMER, FIRST_TIME_CONTRIBUTOR or CONTRIBUTOR. It excludes owners, members, collaborators, bots and unclassified authors. Association is an approximation. The sample can include repeat contributors and PRs closed as duplicates or withdrawn, so the rate cannot predict your own outcome.

## Maintainer responsiveness

Choose a maximum median time for first team reply, first PR review or PR merge in Discover. Save limits in your profile to apply them to For You. Each selected metric must meet its limit with at least three observations. The summary separates insufficient samples, unavailable data and medians above your limit. Saved bookmarks remain visible.

MergeWise starts with five distinct repositories from the loaded issues. Select **Check next 5 repositories** to expand coverage. The filters use the same samples as Repository Insights, and combined checks may take several seconds per repository. Historical medians do not guarantee a response.

## GitHub rate limits

MergeWise queues GitHub REST requests per account. Guests share a queue. When a primary quota runs out, the affected resource waits for GitHub’s reset time. Secondary limits pause requests for the whole account. MergeWise respects Retry-After and otherwise starts with a one-minute wait, doubling it on repeated secondary limits up to 15 minutes.

Cached results stay available. If GitHub throttles part of a multi-skill search, the feed keeps available results and displays a countdown. Select **Retry** after the countdown to request the missing results. Cooldowns are held in memory and clear on restart.

## Tests

Run `npx playwright install chromium --only-shell` then `npm test`. Browser tests start a local server on port 44173 and intercept GitHub-facing data with deterministic fixtures. Verify live OAuth separately with your own app credentials.

## Discovery star minimum

Issue discovery checks each result's repository and includes only repositories with at least 1,000 stars. Signed-in searches batch these checks through GitHub GraphQL. Guest searches use REST requests, which can be slower and consume more rate-limit quota. Repositories whose star counts cannot be checked are omitted, and partial results are indicated. Pagination applies before the star check, so a page can have few or no qualifying results even when later pages have matches.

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


