import {SEARCH_CHOICES, SEARCH_METRIC_VALUES} from './searches.mjs';
export const issueURL = value => typeof value === 'string' && /^https:\/\/github\.com\/[\w-]{1,100}\/[\w.-]{1,100}\/issues\/[1-9]\d{0,8}$/.test(value) && !value.includes('..');
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const fail = (status,message) => {throw Object.assign(Error(message),{localStatus:status});};
export function validateTech(tech) {
  return Array.isArray(tech) && tech.length<=5 && tech.every(t=>typeof t==='string' && t.length<=30 && /^[\p{L}\p{N} .#+_-]+$/u.test(t) && t.trim());
}
export function validatePreferences(prefs, developer=false) {
  if(!object(prefs))return false;
  const keys=new Set(['tech','first','free','low','type','age','sort','response','review','merge',...(developer?[]:['q'])]);
  if(Object.keys(prefs).some(k=>!keys.has(k)))return false;
  if(prefs.tech!==undefined && !(developer?validateTech(prefs.tech):typeof prefs.tech==='string' && prefs.tech.length<=30))return false;
  if(prefs.q!==undefined && (typeof prefs.q!=='string'||prefs.q.length>100))return false;
  for(const key of ['first','free','low'])if(prefs[key]!==undefined && !(developer?typeof prefs[key]==='boolean':[true,false,'1','0','true','false',''].includes(prefs[key])))return false;
  for(const [key,values] of Object.entries(SEARCH_CHOICES))if(prefs[key]!==undefined && !values.includes(String(prefs[key])))return false;
  for(const key of ['response','review','merge'])if(prefs[key]!==undefined && !SEARCH_METRIC_VALUES.includes(String(prefs[key])))return false;
  return !developer || validateTech(prefs.tech);
}
export function validateBookmark(issue) {
  if(!object(issue)||!issueURL(issue.url)||!Number.isInteger(issue.number)||Number(issue.url.split('/').at(-1))!==issue.number ||
    typeof issue.repo!=='string'||!/^\w[\w-]{0,99}\/[\w.-]{1,100}$/.test(issue.repo)||issue.repo.includes('..')||
    typeof issue.title!=='string'||!issue.title.trim()||issue.title.length>512||JSON.stringify(issue).length>64000)return false;
  for(const [key,value] of Object.entries(issue)) {
    if(['__proto__','constructor','prototype'].includes(key))return false;
    if(['labels','matches','searchReasons'].includes(key)) {
      if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||v.length>500))return false;
    }else if(value!==null && !['string','number','boolean'].includes(typeof value))return false;
    if(typeof value==='string' && value.length>20000)return false;
  }
  for(const key of ['comments','assigned','indexCheckedAt'])if(issue[key]!==undefined && (!Number.isFinite(issue[key])||issue[key]<0))return false;
  for(const key of ['date','updated'])if(issue[key]!==undefined && (typeof issue[key]!=='string'||!Number.isFinite(Date.parse(issue[key]))))return false;
  return true;
}
export async function readJSON(req, maxBytes) {
  const chunks=[];let length=0;
  if(Number(req.headers['content-length'])>maxBytes)fail(413,'Request too large.');
  if(req.rawBody) {length=req.rawBody.length;if(length>maxBytes)fail(413,'Request too large.');chunks.push(req.rawBody);}
  else for await(const part of (req.iterator?req.iterator({destroyOnReturn:false}):req)) {
    const chunk=Buffer.isBuffer(part)?part:Buffer.from(part);length+=chunk.length;
    if(length>maxBytes){req.resume?.();fail(413,'Request too large.');}chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'Invalid JSON body.');}
}
export function securityHeaders(res, secure=false) {
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
}
export function createLimiter(now=Date.now,maxEntries=10000) {
  const buckets=new Map();
  return {check(key,limit,window=60000) {
    const time=now();let row=buckets.get(key);
    if(!row||row.until<=time) {
      if(buckets.size>=maxEntries){for(const [id,r] of buckets)if(r.until<=time)buckets.delete(id);}
      if(!buckets.has(key)&&buckets.size>=maxEntries)fail(503,'Server busy. Retry shortly.');
      row={count:0,until:time+window};buckets.set(key,row);
    }
    if(++row.count>limit)throw Object.assign(Error('Too many requests. Retry shortly.'),{localStatus:429,retryAt:row.until});
  },get size(){return buckets.size;}};
}
