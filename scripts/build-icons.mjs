import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const library=require('lucide');
const text=(await Promise.all(['public/app.js','public/index.html'].map(f=>readFile(f,'utf8')))).join('\n');
const names=new Set();
for(const match of text.matchAll(/["']([a-z][a-z0-9-]{0,40})["']/g)){
 const name=match[1].split('-').filter(Boolean).map(x=>x[0].toUpperCase()+x.slice(1)).join('');
 if(Array.isArray(library[name]))names.add(name);
}
const list=[...names].sort();
await mkdir('.firebase-build',{recursive:true});
const entry=`import {createIcons,${list.join(',')}} from ${JSON.stringify(resolve('node_modules/lucide/dist/esm/lucide.mjs'))};\nconst icons={${list.join(',')}};globalThis.lucide={createIcons:(options={})=>createIcons({...options,icons})};`;
await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,minify:true,format:'iife',outfile:'public/icons.js',legalComments:'none',banner:{js:'/*!\n'+await readFile('node_modules/lucide/LICENSE','utf8')+'\n*/'}});
console.log('Built',list.length,'local icons:',(await stat('public/icons.js')).size,'bytes.');
