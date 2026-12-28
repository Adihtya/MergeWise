import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {issueURL,validateBookmark,validatePreferences,validateTech,readJSON,createLimiter,securityHeaders} from './security.mjs';

test('security: bounded parsing, input validation and finite abuse buckets',async()=>{
 const req=Readable.from([Buffer.from('"éé"')]);req.headers={};
 await assert.rejects(readJSON(req,5),e=>e.localStatus===413);
 const invalid=Readable.from(['{']);invalid.headers={};await assert.rejects(readJSON(invalid,100),e=>e.localStatus===400);
 assert(!issueURL('javascript:alert(1)'));assert(!issueURL('https://github.com.evil.example/org/repo/issues/1'));
 assert(!issueURL('https://github.com/org/../issues/1'));assert(!issueURL('https://user@github.com/org/repo/issues/1'));
 assert(!validateTech(['<script>']));assert(!validateTech(Array(6).fill('Go')));
 assert(!validatePreferences(JSON.parse('{"__proto__":{}}')));assert(!validatePreferences({q:{}}));
 assert(validatePreferences({tech:['Python'],first:true,type:'Bug'},true));
 let now=0;const limiter=createLimiter(()=>now,2);limiter.check('a',2);limiter.check('a',2);
 assert.throws(()=>limiter.check('a',2),e=>e.localStatus===429&&e.retryAt===60000);
 limiter.check('b',2);assert.throws(()=>limiter.check('c',2),e=>e.localStatus===503);assert.equal(limiter.size,2);
 now=60001;limiter.check('c',2);assert(limiter.size<=2);
 const headers={};securityHeaders({setHeader:(k,v)=>headers[k]=v},true);assert.equal(headers['X-Frame-Options'],'DENY');assert.match(headers['Strict-Transport-Security'],/31536000/);
});

test('security: HTTP routes, session isolation, hostile profile writes and throttling',async t=>{
 const dir=await mkdtemp('/private/tmp/mergewise-security-');const db=dir+'/test.sqlite';await writeFile(db,'',{mode:0o600});
 let handler;const server=http.createServer((q,s)=>handler(q,s));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 process.env.APP_URL=origin;process.env.BACKEND_URL=origin;process.env.MERGEWISE_DB=db;process.env.MERGEWISE_STORAGE='sqlite';
 process.env.GITHUB_CLIENT_ID='fixture';process.env.GITHUB_CLIENT_SECRET='fixture';
 const nativeFetch=globalThis.fetch;
 globalThis.fetch=(url,options)=>String(url).startsWith('https://api.github.com/')?Promise.reject(Error('PRIVATE_UPSTREAM_DETAIL')):nativeFetch(url,options);
 ({handler}=await import('./server.mjs'));
 globalThis.fetch=nativeFetch;
 const {createStore}=await import('./storage/index.mjs');const store=await createStore();
 const session='a'.repeat(64);await store.replaceSession(undefined,session,{token:'fixture',user:{id:101,login:'fixture'},until:Date.now()+60000});
 t.after(async()=>{store.close();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});});
 const get=path=>fetch(origin+path);
 const post=(path,body,headers={})=>fetch(origin+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+session,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
 for(const path of ['/.env','/firebase-admin.json','/server.mjs','/security.mjs','/mergewise.sqlite','/admin','/users'])assert.equal((await get(path)).status,404,path);
 for(const path of ['/linked','/profile','/logout','/session','/issue']){const r=await get(path);assert.equal(r.status,405,path);assert.equal(r.headers.get('allow'),'POST');}
 assert.equal((await post('/me',{})).status,405);
 assert.equal((await get('/detect')).status,401);
 assert.equal((await post('/profile',{}, {Origin:'https://evil.example'})).status,403);
 assert.equal((await post('/linked',{}, {Authorization:''})).status,401);
 for(const path of ['/linked','/profile','/issue'])assert.equal((await post(path,'{')).status,400,path);
 assert.equal((await post('/issue',{ref:'x'.repeat(5000)})).status,413);
 const health=await get('/health');assert.equal(health.headers.get('x-content-type-options'),'nosniff');assert.equal(health.headers.get('x-frame-options'),'DENY');
 assert.match(health.headers.get('content-security-policy'),/object-src 'none'/);
 const me=await(await fetch(origin+'/me?account=999',{headers:{Authorization:'Bearer '+session}})).json();assert.equal(me.user.id,101);assert(!JSON.stringify(me).includes('fixture-token'));assert.equal(me.token,undefined);
 const url='https://github.com/fixture/repo/issues/1';
 const issue={url,repo:'fixture/repo',number:1,title:'Fixture',labels:[],matches:[]};assert(validateBookmark(issue));
 const change={action:'bookmark',account:101,url,issue};
 assert.equal((await post('/profile',{...change,account:999})).status,409);
 for(const bad of [{...issue,url:'javascript:alert(1)'},{...issue,number:2},{...issue,labels:{}},{...issue,title:{}},{...issue,repo:'../private'}])assert.equal((await post('/profile',{...change,url:bad.url,issue:bad})).status,400);
 assert.equal((await post('/profile',{action:'search',account:101,tech:['Go'],prefs:{q:{}}})).status,400);
 assert.equal((await post('/profile',{action:'developer',account:101,tech:[],prefs:{},previous:null,developer:{tech:['Go'],first:{}}})).status,400);
 assert.equal((await post('/profile',change)).status,200);
 assert.equal((await store.readProfile(101)).saved.length,1);assert.equal(await store.readProfile(999),null);
 const upstream=await(await get('/insights?repo=fixture/repo')).text();assert(!upstream.includes('PRIVATE_UPSTREAM_DETAIL'));
 let limited;for(let i=0;i<130;i++){const r=await post('/profile','{');if(r.status===429){limited=r;break;}}
 assert(limited);assert(Number(limited.headers.get('retry-after'))>0);assert.equal((await get('/health')).status,200);
 const second='b'.repeat(64);await store.replaceSession(undefined,second,{token:'fixture',user:{id:101,login:'fixture'},until:Date.now()+60000});
 const logout=await post('/logout',{});assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await(await fetch(origin+'/me',{headers:{Authorization:'Bearer '+session}})).json()).user,undefined);
 assert.equal((await(await fetch(origin+'/me',{headers:{Authorization:'Bearer '+second}})).json()).user.id,101);
 const invalidURL=await new Promise((resolve,reject)=>{const r=http.request(origin,{path:'http://[',method:'GET'},s=>{s.resume();s.on('end',()=>resolve(s.statusCode));});r.on('error',reject);r.end();});assert.equal(invalidURL,400);
});
