import { detectClaims } from "./claims.mjs";
// Read both closing relationships and GitHub PR cross-references; ordinary issue mentions are not PRs.
export function validIssue(ref) {
  return (
    typeof ref === "string" &&
    /^[\w-]{1,100}\/[\w.-]{1,100}#[1-9]\d{0,8}$/.test(ref)
  );
}
export async function linkedPRs(refs, request) {
  const fields = refs.map((ref, index) => {
    const [owner, name, number] = ref.split(/[\/#]/);
    return `r${index}: repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}) {
      issue(number:${Number(number)}) {
        timelineItems(last:50, itemTypes:[CROSS_REFERENCED_EVENT]) {
          pageInfo { hasPreviousPage }
          nodes { ... on CrossReferencedEvent { source { __typename ... on PullRequest { number title url state isDraft } } } }
        }
        comments(last:20) { totalCount nodes { author { __typename login } createdAt url body isMinimized } }
        closedByPullRequestsReferences(first:5, includeClosedPrs:false, excludeUserLinked:false) {
          totalCount nodes { number title url state isDraft }
        }
      }
    }`;
  });
  const { data, errors } = await request("query {" + fields.join("\n") + "}");
  return refs.map((ref, index) => {
    const alias = "r" + index;
    const failed = (field) =>
      errors?.some(
        (e) =>
          !e.path ||
          (e.path[0] === alias && (!e.path[2] || e.path[2] === field)),
      );
    const comments = data?.[alias]?.issue?.comments?.nodes;
    const claims =
      Array.isArray(comments) && !failed("comments")
        ? detectClaims(comments)
        : undefined;
    const total = data?.[alias]?.issue?.comments?.totalCount;
    const activity = Number.isInteger(total) && total >= 0 && !failed("comments")
      ? { comments: total, checkedAt: Date.now() } : {};
    const unavailable = claims || activity.checkedAt
      ? { count: null, pulls: [], ...activity, ...(claims ? {claims} : {}) } : null;
    const issue = data?.[alias]?.issue;
    const links = issue?.closedByPullRequestsReferences;
    const timeline = issue?.timelineItems;
    const closingValid = !failed('closedByPullRequestsReferences') && Array.isArray(links?.nodes) &&
      Number.isInteger(links.totalCount) && links.totalCount >= links.nodes.length;
    const timelineValid = !failed('timelineItems') && Array.isArray(timeline?.nodes) &&
      typeof timeline.pageInfo?.hasPreviousPage === 'boolean';
    let complete = closingValid && timelineValid && !timeline.pageInfo.hasPreviousPage && links.totalCount === links.nodes.length;
    const found = new Map();
    function add(pr, referenced=false) {
      if(!pr || !['OPEN','CLOSED','MERGED'].includes(pr.state) || !Number.isInteger(pr.number) ||
        !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(pr.url) ||
        Number(pr.url.split('/').at(-1)) !== pr.number || typeof pr.title !== 'string') {
        complete=false;return;
      }
      if(pr.state==='OPEN' && (!found.has(pr.url) || !referenced))found.set(pr.url,{number:pr.number,title:pr.title,url:pr.url,state:pr.state,isDraft:!!pr.isDraft,...(referenced?{referenced:true}:{})});
    }
    if(closingValid) for(const pr of links.nodes)add(pr);
    if(timelineValid) for(const event of timeline.nodes) {
      const source=event?.source;
      if(source?.__typename==='PullRequest')add(source,true);
      else if(source?.__typename!=='Issue')complete=false;
    }
    const pulls=[...found.values()];
    if(!pulls.length && !complete)return unavailable;
    return { count:pulls.length, pulls, ...activity, ...(complete?{}:{incomplete:true}), ...(claims?{claims}:{}) };
  });
}
