import {readFile,writeFile} from 'node:fs/promises';
const swoc=JSON.parse(await readFile('data/swoc.json'));
const discover=['microsoft/vscode','facebook/react','vercel/next.js','nodejs/node','python/cpython','pandas-dev/pandas','rust-lang/rust','golang/go','microsoft/TypeScript','vuejs/core','django/django','kubernetes/kubernetes'];
const refs=[...new Set([...discover,...swoc.projects.map(p=>p.repo)])];
const auth=process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET ? 'Basic '+Buffer.from(process.env.GITHUB_CLIENT_ID+':'+process.env.GITHUB_CLIENT_SECRET).toString('base64'):undefined;
const result={updatedAt:Date.now(),repos:[],failed:[]};
async function get(path){const r=await fetch('https://api.github.com/'+path,{headers:{'User-Agent':'MergeWise',...(auth?{Authorization:auth}:{})},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
let cursor=0;
await Promise.all(Array.from({length:4},async()=>{while(cursor<refs.length){const repo=refs[cursor++];try{const meta=await get('repos/'+repo);if(meta.private||meta.archived)continue;const rows=await get('repos/'+repo+'/issues?state=open&sort=updated&per_page=50');result.repos.push({repo,language:meta.language,stars:meta.stargazers_count,swoc:swoc.projects.some(p=>p.repo===repo),items:rows.filter(i=>!i.pull_request).map(i=>({repo,number:i.number,title:i.title,body:(i.body||'').slice(0,1500),labels:i.labels.map(l=>l.name),assigned:i.assignees.length,comments:i.comments,date:i.created_at,updated:i.updated_at,url:i.html_url,repo_language:meta.language}))});}catch(e){result.failed.push({repo,error:e.message})}}}));
await writeFile('data/issue-index.json',JSON.stringify(result));
console.log(JSON.stringify({repositories:result.repos.length,issues:result.repos.reduce((n,r)=>n+r.items.length,0),failed:result.failed.length}));
