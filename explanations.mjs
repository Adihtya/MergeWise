// Pure functions for generating personalized issue recommendation explanations.
// Accepts structured data and returns explanation objects that can be independently
// tested and rendered. No arbitrary percentages, fabricated confidence scores, or
// misleading accuracy estimates.

export function skillMatches(issue, developer) {
  if (!developer || !developer.tech || developer.tech.length === 0) return null;

  const issueMatches = [];
  const repoLanguages = new Set(
    (issue.repo_language || "")
      .toLowerCase()
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean),
  );

  for (const skill of developer.tech) {
    const lowerSkill = skill.toLowerCase();
    let languageMatch = false;
    let keywordMatch = false;
    let matchReason = "";

    // Check if skill matches repository primary language
    if (repoLanguages.has(lowerSkill)) {
      languageMatch = true;
      matchReason = `${skill} is the repository's primary language`;
    }

    // Check if skill matches issue title/body keywords
    const issueBody = (issue.body || "").toLowerCase();
    const issueTitle = (issue.title || "").toLowerCase();
    const skillInIssue =
      issueBody.includes(lowerSkill) || issueTitle.includes(lowerSkill);

    if (skillInIssue) {
      // Differentiate: don't claim repo uses framework just because name appears in issue
      // Only mark as keyword match if it's a framework/technology or the skill is not a repo language match
      const isFramework =
        /^(React|Vue|Angular|Next.js|Nuxt|Svelte|Express|Fastify|Django|Flask|FastAPI|Tailwind|jQuery|jQuery UI|Lodash|Moment|Chalk|Chai|Sinon|Mocha|Jest)$/i.test(
          skill,
        );
      if (isFramework || !languageMatch) {
        keywordMatch = true;
        if (!languageMatch) {
          matchReason = `${skill} is mentioned in the issue description`;
        } else {
          // Both language and keyword match - differentiate
          matchReason = `${skill} is the repository's primary language and mentioned in the issue`;
        }
      }
    }

    if (languageMatch || keywordMatch) {
      issueMatches.push({
        technology: skill,
        reason: matchReason,
        type: languageMatch ? "language" : "keyword",
        // Track both match types for accurate reporting
        isLanguageMatch: languageMatch,
        isKeywordMatch: keywordMatch,
      });
    }
  }

  if (issueMatches.length === 0) return null;

  return {
    count: issueMatches.length,
    total: developer.tech.length,
    matches: issueMatches,
  };
}

export function contributionPreferences(issue, developer) {
  if (!developer) return null;

  const prefs = [];
  const issues = [];

  // Good first issue
  if (developer.prefs?.first && issue.labels?.includes("good first issue")) {
    prefs.push({ key: "first", matched: true, label: "Good first issue" });
  } else if (developer.prefs?.first) {
    issues.push("not labeled good first issue");
  }

  // Unassigned
  if ((developer.prefs?.free && issue.assigned === 0) || 0) {
    prefs.push({ key: "free", matched: true, label: "Unassigned" });
  } else if (developer.prefs?.free) {
    issues.push("currently assigned");
  }

  // Preferred issue type
  if (
    developer.prefs?.type &&
    developer.prefs.type !== "All types" &&
    issue.labels?.some(
      (l) =>
        l.toLowerCase() ===
        ({ Bug: "bug", Feature: "enhancement", Documentation: "documentation" }[
          developer.prefs.type
        ] || developer.prefs.type.toLowerCase()),
    )
  ) {
    prefs.push({
      key: "type",
      matched: true,
      label: `Matches your preferred issue type: ${developer.prefs.type}`,
    });
  } else if (developer.prefs?.type && developer.prefs.type !== "All types") {
    issues.push("different issue type");
  }

  // Preferred issue age
  if (Number(developer.prefs?.age) > 0) {
    const issueAgeDays = Math.floor(
      (Date.now() - new Date(issue.date)) / 86400000,
    );
    const prefAge = parseInt(developer.prefs.age, 10);
    if (issueAgeDays <= prefAge) {
      prefs.push({
        key: "age",
        matched: true,
        label: `Open ${issueAgeDays} day${issueAgeDays !== 1 ? "s" : ""}, within your ${developer.prefs.age}-day preference`,
      });
    } else {
      issues.push(
        `opened ${issueAgeDays} days ago, outside your ${developer.prefs.age}-day preference`,
      );
    }
  }

  return {
    count: prefs.filter((p) => p.matched).length,
    total: prefs.length,
    matched: prefs.filter((p) => p.matched),
    issues,
  };
}

export function availabilityStatus(issue, linkedPrs, claims) {
  if (!linkedPrs && !claims) return null;

  const signals = [];
  const hasAssignee = issue.assigned > 0;

  // Assignment status
  if (!hasAssignee) {
    signals.push({ type: "unassigned", status: "✓ No assignee" });
  } else {
    signals.push({
      type: "assigned",
      status: `Assignee: ${issue.assigned > 0 ? "has assignee" : "no assignee"}`,
    });
  }

  // Open linked pull requests
  if (linkedPrs) {
    if (linkedPrs.count > 0) {
      signals.push({
        type: "open-prs",
        status: `⚠ ${linkedPrs.count} open linked pull request${linkedPrs.count > 1 ? "s" : ""} detected`,
      });
      linkedPrs.pulls.slice(0, 3).forEach((pr) => {
        signals.push({
          type: "pr-detail",
          status: `  - #${pr.number}: ${pr.title} ${pr.isDraft ? "(draft)" : ""}`,
        });
      });
    } else if (linkedPrs.count === 0) {
      signals.push({
        type: "open-prs",
        status: "✓ No open linked pull requests detected",
      });
    }
  }

  // Claim signals
  if (Array.isArray(claims)) {
    if (claims.length > 0) {
      claims.slice(0, 3).forEach((c) => {
        signals.push({
          type: "claim",
          status: `⚠ Possible claim by ${c.author} ${c.active ? "active" : "inactive"}`,
        });
      });
    } else {
      signals.push({
        type: "claim",
        status: "✓ No recent claim signals detected",
      });
    }
  }

  return {
    count: signals.length,
    signals,
  };
}

export function repositoryInsights(repo, insights) {
  if (!insights) return null;

  const sections = [];

  // First response time
  if (insights.response && insights.response.n >= 3) {
    sections.push({
      key: "response",
      label: "First response",
      value: `${insights.response.h} ${insights.response.n === 1 ? "hour" : "hours"}`,
      status: "positive",
    });
  } else if (insights.response) {
    sections.push({
      key: "response",
      label: "First response",
      value: `${insights.response.n} observations (insufficient data)`,
      status: "neutral",
    });
  }

  // First PR review time
  if (insights.review && insights.review.n >= 3) {
    sections.push({
      key: "review",
      label: "First PR review",
      value: `${Math.round(insights.review.h * 10) / 10} hours`,
      status: "positive",
    });
  } else if (insights.review) {
    sections.push({
      key: "review",
      label: "First PR review",
      value: `${insights.review.n} observations (insufficient data)`,
      status: "neutral",
    });
  }

  // PR merge time
  if (insights.merge && insights.merge.n >= 3) {
    sections.push({
      key: "merge",
      label: "PR merge time",
      value: `${Math.round(insights.merge.h * 10) / 10} hours`,
      status: "positive",
    });
  } else if (insights.merge) {
    sections.push({
      key: "merge",
      label: "PR merge time",
      value: `${insights.merge.n} observations (insufficient data)`,
      status: "neutral",
    });
  }

  // External contributor merge rate
  if (insights.external) {
    if (insights.external.percent !== null) {
      sections.push({
        key: "external",
        label: "External contributor merge rate",
        value: `${insights.external.percent}% (${insights.external.merged}/${insights.external.total})`,
        status: "positive",
      });
    } else {
      sections.push({
        key: "external",
        label: "External contributor merge rate",
        value: `${insights.external.total} observations, no percentage available`,
        status: "neutral",
      });
    }
  }

  return {
    count: sections.length,
    sections,
  };
}

export function personalizedSummary(
  issue,
  skillData,
  contribData,
  availabilityData,
  insightsData,
) {
  const parts = [];

  // Skill matches
  if (skillData && skillData.count > 0) {
    const matchPhrase =
      skillData.count === 1
        ? `matches 1 of your ${skillData.total} selected skills`
        : `matches ${skillData.count} of your ${skillData.total} selected skills`;
    parts.push(matchPhrase);

    skillData.matches.slice(0, 3).forEach((m) => {
      parts.push(m.reason);
    });
  }

  // Contribution preferences
  if (contribData && contribData.matched.length > 0) {
    contribData.matched.forEach((m) => {
      parts.push(m.label);
    });
  }

  // Availability
  if (availabilityData) {
    availabilityData.signals.slice(0, 3).forEach((s) => {
      parts.push(s.status);
    });
  }

  // Repository insights
  if (insightsData && insightsData.sections.length > 0) {
    insightsData.sections.slice(0, 3).forEach((s) => {
      parts.push(`${s.label}: ${s.value}`);
    });
  }

  return parts.length > 0 ? parts.join(". ") + "." : "";
}

export function shouldShowExplanation(issue, developer) {
  // Show explanation if we have any data to display
  if (!developer) return false;
  if (skillMatches(issue, developer)) return true;
  const contrib = contributionPreferences(issue, developer);
  if (contrib && contrib.matched.length > 0) return true;
  return false;
}

// Quick Wins selection based on beginner-friendly signals
// Returns structured data for rendering or null if no issues match
export function quickWins(issues, developer, linkedCache, claimsCache) {
  // Filter issues based on beginner-friendly signals
  const candidates = [];

  for (const issue of issues) {
    // Must have good first issue label
    if (!issue.labels?.includes("good first issue")) continue;

    // Must be unassigned
    if (issue.assigned !== 0) continue;

    // Check for open linked pull requests
    const linked = linkedCache?.[issue.url];
    if (!linked) continue; // Skip if we can't check linked PRs

    if (linked.count !== 0) continue; // Has open linked PRs

    // Check for comment-based claims
    const claims = claimsCache?.[issue.url];
    if (!Array.isArray(claims) || claims.length > 0) continue; // Has recent claims

    // Issue meets basic beginner criteria
    candidates.push({
      issue,
      // Add any matching skills for explanation
      skillMatches: developer ? skillMatches(issue, developer) : null,
    });
  }

  // Sort: issues with more skill matches first, then by most recent
  candidates.sort((a, b) => {
    if (!a.skillMatches && !b.skillMatches) return 0;
    if (!a.skillMatches) return 1;
    if (!b.skillMatches) return -1;
    return b.skillMatches.count - a.skillMatches.count;
  });

  return candidates.length > 0 ? candidates : null;
}

// Rank locally: shared public candidates never contain a user's preferences.
// This score orders candidates, not a probability or a guarantee of availability.
export function rankPersonalIssues(issues, developer = {}, userId = "", now = Date.now()) {
  const skills = new Set((developer.tech || []).map(t=>t.toLowerCase()));
  const hash = text => { let h=2166136261; for (const c of text) h=Math.imul(h ^ c.charCodeAt(0),16777619); return h>>>0; };
  const scored = issues.map((item,index)=>{
    const matched = new Set([...(item.matches||[]), ...(skillMatches(item,developer)?.matches||[]).map(m=>m.technology)]
      .map(t=>t.toLowerCase()).filter(t=>skills.has(t)));
    const labels = (item.labels||[]).map(t=>t.toLowerCase());
    const preferredType = {Bug:"bug",Feature:"enhancement",Documentation:"documentation"}[developer.type];
    const preference = (developer.first && labels.includes("good first issue") ? 2 : 0)
      + (developer.free && item.assigned === 0 ? 1 : 0)
      + (preferredType && labels.includes(preferredType) ? 1 : 0);
    return {item,index,score:matched.size*100 + preference*10,
      tie:hash(String(userId)+":"+Math.floor(now/86400000)+":"+item.url)};
  });
  scored.sort((a,b)=>b.score-a.score || (developer.sort === "Discussion"
    ? a.item.comments-b.item.comments
    : Math.floor(Date.parse(b.item[developer.sort === "Updated" ? "updated" : "date"]||b.item.date)/86400000)
      - Math.floor(Date.parse(a.item[developer.sort === "Updated" ? "updated" : "date"]||a.item.date)/86400000))
    || a.tie-b.tie || a.index-b.index);
  // Diversify within equal relevance tiers without promoting a weaker skill match.
  const ranked=[], counts=new Map();
  while(scored.length) {
    const top=scored[0].score;
    let best=0;
    for(let i=1;i<scored.length && scored[i].score===top;i++)
      if((counts.get(scored[i].item.repo)||0)<(counts.get(scored[best].item.repo)||0)) best=i;
    const [{item}]=scored.splice(best,1);
    ranked.push(item);counts.set(item.repo,(counts.get(item.repo)||0)+1);
  }
  return ranked;
}
