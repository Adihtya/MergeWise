import {writeFile} from 'node:fs/promises';
const source='https://www.swoc.in/projects';
const response=await fetch(source,{signal:AbortSignal.timeout(20000)});
if(!response.ok)throw Error('Official SWoC list unavailable: '+response.status);
const html=await response.text();
if(html.length>5000000)throw Error('Unexpectedly large SWoC response');
const match=html.match(/var PROJECTS = \/\*__PROJECTS__\*\/ (\[.*?\]);/s);
if(!match)throw Error('Official page format changed; existing snapshot preserved.');
const raw=JSON.parse(match[1]),projects=new Map();
for(const p of raw){
 if(!/^[A-Za-z0-9-]+$/.test(p.owner||'')||! /^(?!\.\.?$)[A-Za-z0-9_.-]+$/.test(p.repo||'')||typeof p.projectName!=='string')throw Error('Invalid project entry; snapshot preserved.');
 const repo=p.owner+'/'+p.repo.replace(/\.git$/,'');
 projects.set(repo.toLowerCase(),{repo,name:p.projectName,tech:Array.isArray(p.techStack)?p.techStack.filter(x=>typeof x==='string'):[]});
}
if(!projects.size)throw Error('Empty official list; existing snapshot preserved.');
const season=html.match(/Season \d+ · Winter \d{4}[–-]\d{2}/)?.[0];
if(!season)throw Error('Cannot verify the SWoC season; snapshot preserved.');
await writeFile('data/swoc.json',JSON.stringify({source,season,updatedAt:new Date().toISOString(),projects:[...projects.values()]},null,2)+'\n');
console.log('Updated official SWoC snapshot:',projects.size,'repositories.');
