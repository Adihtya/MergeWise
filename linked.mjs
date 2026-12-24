// Only issue references enter the query. GitHub supplies the closing relationship.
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
        closedByPullRequestsReferences(first:5, includeClosedPrs:false, excludeUserLinked:false) {
          totalCount nodes { number title url state isDraft }
        }
      }
    }`;
  });
  const { data, errors } = await request("query {" + fields.join("\n") + "}");
  return refs.map((ref, index) => {
    const alias = "r" + index;
    if (errors?.some((e) => !e.path || e.path[0] === alias)) return null;
    const links = data?.[alias]?.issue?.closedByPullRequestsReferences;
    if (!Array.isArray(links?.nodes) || !Number.isInteger(links.totalCount))
      return null;
    const pulls = links.nodes.filter(
      (pr) =>
        pr?.state === "OPEN" &&
        /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/pull\/\d+$/.test(pr.url),
    );
    if (
      pulls.length !== links.nodes.length ||
      (!pulls.length && links.totalCount)
    )
      return null;
    return { count: links.totalCount, pulls };
  });
}
