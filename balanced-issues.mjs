// Reserve space for recent, beginner and help-wanted opportunities.
export function balanceIssues(groups, limit=75) {
  const found=new Map();
  for(let offset=0;found.size<limit;offset++){
    let any=false;
    for(const group of groups){const row=group[offset];if(!row)continue;any=true;
      if(!row.pull_request && row.state!=='closed')found.set(row.number,row);
      if(found.size===limit)break;
    }
    if(!any)break;
  }
  return [...found.values()];
}
export async function collectBalancedIssues(repo,get) {
  const root='repos/'+repo+'/issues?state=open&per_page=50&';
  return balanceIssues(await Promise.all([
    get(root+'sort=created&direction=desc'),
    get(root+'sort=updated&direction=desc&labels=good%20first%20issue'),
    get(root+'sort=updated&direction=desc&labels=help%20wanted'),
  ]));
}
