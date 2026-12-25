#!/usr/bin/env node
// Deterministic quality gate: compare built main and PR and check new article HTML.
// Read-only. No network access, browser, or credentials required.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, relative, sep, join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name) => { const i=args.indexOf(name); return i<0?null:args[i+1]; };
const baseSha=arg('--base-sha');
const baseDir=resolve(arg('--base-dir')||'');
const currentDir=resolve(arg('--current-dir')||'dist');
if (!/^[a-f0-9]{40}$/.test(baseSha||'')||!existsSync(baseDir)||!existsSync(currentDir)) {
  console.error('QA FAIL: requires --base-sha SHA --base-dir path --current-dir path'); process.exit(2);
}
const issues=[];
const err=(msg)=>issues.push(msg);
const read=(p)=>readFileSync(p,'utf8');
function files(root) {
  const result=new Map();
  function visit(dir) {
    for (const e of readdirSync(dir,{withFileTypes:true})) {
      const full=join(dir,e.name);
      if (e.isDirectory()) visit(full);
      else if (e.isFile()) result.set(relative(root,full).split(sep).join('/'),full);
    }
  }
  visit(root); return result;
}
function attr(tag,key) {
  const r=new RegExp('\\s'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i');
  const m=tag.match(r);return m?(m[1]??m[2]):null;
}
function tag(html,name,key,value) {
  return [...html.matchAll(new RegExp('<'+name+'\\b[^>]*>','gi'))]
    .map(x=>x[0]).find(x=>attr(x,key)===value);
}
function checkPage(file) {
  const m=file.match(/^src\/content\/(blog|cases)\/(en\/)?([a-z0-9-]+)\.mdx?$/);
  if(!m){err('Unsupported content file: '+file);return null;}
  const sec=m[1],locale=m[2]?'en':'ru',slug=m[3];
  const route=(locale==='en'?'en/':'')+sec+'/'+slug+'/';
  const legacy=/^(?:post|case)-[0-9]+$/.test(slug);
  if(legacy) {
    const counterpart='src/content/'+sec+'/'+(locale==='en'?'':'en/')+slug+'.md';
    try {execFileSync('git',['cat-file','-e',baseSha+':'+counterpart],{stdio:'ignore'});}
    catch {err('Numbered URL allowed ONLY for translation of a published legacy counterpart: '+route);}
  } else if(slug.length<8||slug.length>70||!slug.includes('-')||/--|^-|-$/.test(slug)||/^(?:new|blog|article|post|case)-/.test(slug)) {
    err('New original content requires a short descriptive SEO URL, not an arbitrary file ID: '+route);
  }
  const built=join(currentDir,route,'index.html');
  if(!existsSync(built)){err('Missing built route: '+route);return null;}
  const source=read(file),html=read(built);
  if(/<\s*script\b|\bonerror\s*=|\bonload\s*=|javascript:/i.test(source))
    err('New Markdown contains unsafe active HTML/URL: '+file);
  const front=source.startsWith('---\n')?source.slice(4,source.indexOf('\n---\n',4)): '';
  const image=front.match(/\n\s*image:\s*\n\s*src:\s*["']([^"']+)["']/)?.[1];
  if(!image||!/^\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|avif)$/i.test(image)){
    err('Missing or unsafe SEO image: '+file);return {file,route};
  }
  const imgFile=resolve(currentDir,image.slice(1));
  if(!imgFile.startsWith(currentDir+sep)||!existsSync(imgFile)||statSync(imgFile).size===0)
    err('Missing rendered image asset: '+image);
  const article=html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  if(!article){err('No visible article body: '+route);return {file,route};}
  const bodyImages=[...article.matchAll(/<img\b[^>]*>/gi)].map(x=>x[0])
    .filter(x=>attr(x,'src')===image);
  if(bodyImages.length!==1||!(attr(bodyImages[0]||'','alt')||'').trim())
    err('Visible image missing or alt empty: '+route);
  const og=tag(html,'meta','property','og:image');
  if(!og||new URL(attr(og,'content')||'', 'https://www.ivandubai.xyz').pathname!==image)
    err('OG image inconsistent: '+route);
  if([...html.matchAll(/<h1(?:\s|>)/gi)].length!==1)err('H1 count invalid: '+route);
  if(html.match(/<html\b[^>]*\blang="([^"]+)"/)?.[1]!==locale)err('Language invalid: '+route);
  const expectedUrl='https://www.ivandubai.xyz/'+route;
  if(attr(tag(html,'link','rel','canonical')||'','href')!==expectedUrl)
    err('Canonical incorrect: '+route);
  const desc=attr(tag(html,'meta','name','description')||'','content');
  if(!desc||desc.length>150)err('Missing or long SEO description: '+route);
  if(!/<title>\s*[^<]+\s*<\/title>/i.test(html))err('Missing title: '+route);
  const ld=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  let articleObj,person;
  for(const [,raw] of ld){
    try {
      const data=JSON.parse(raw);const objs=data['@graph']|| (Array.isArray(data)?data:[data]);
      for(const x of objs){
        if(x['@type']==='Article')articleObj=x;
        if(x['@type']==='Person')person=x;
      }
    }catch{err('Unparseable JSON-LD: '+route);}
  }
  if(!articleObj||articleObj.url!==expectedUrl||!articleObj.datePublished||
     !String(articleObj.image||'').includes(image)||!articleObj.author?.['@id'])
    err('Missing/invalid Article JSON-LD: '+route);
  if(!person&&!html.includes('https://www.ivandubai.xyz/#person'))
    err('Missing Person reference: '+route);
  const twin=(locale==='en'?'':'en/')+sec+'/'+slug+'/index.html';
  if(existsSync(join(currentDir,twin))){
    const counterpart=read(join(currentDir,twin));
    if(!html.includes('hreflang="en"')||!html.includes('hreflang="ru"')||
       !counterpart.includes('hreflang="en"')||!counterpart.includes('hreflang="ru"'))
      err('Missing reciprocal hreflang: '+route);
  }
  if(!read(join(currentDir,'sitemap-0.xml')).includes(expectedUrl))
    err('Missing sitemap URL: '+route);
  if(sec==='blog'&&existsSync(join(currentDir,'rss.xml'))&&!read(join(currentDir,'rss.xml')).includes(expectedUrl))
    err('Missing RSS URL: '+route);
  return {file,route,image};
}
// Published corrections are exceptional: the approval is read from the trusted
// base Git tree, never the candidate filesystem. A changed before blob consumes
// the authorization; a subsequent correction needs a separately reviewed entry.
const manifestPath='release/owner-approved-edits.json';
const gitText=(args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const fullSha=(v)=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const keysAre=(obj,keys)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).sort().join('\0')===[...keys].sort().join('\0');
const exactSet=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&
  new Set(b).size===b.length&&a.every(x=>b.includes(x));
const isGovernance=(p)=>p===manifestPath||p.startsWith('.github/workflows/')||
  /^scripts\/(?:verify-content-release|test-release-controls|release-control|publish-release|verify-live-parity|verify-blog-after-article)\.mjs$/.test(p);
const isContent=(p)=>p.startsWith('src/content/')||p.startsWith('public/');
function treeBlob(commit,path) {
  const value=gitText(['ls-tree','-z','--full-tree',commit,'--',path]);
  const m=value.match(/^100644 blob ([a-f0-9]{40})\t([^\0]+)\0$/);
  if(!m||m[2]!==path)throw new Error('Expected regular 100644 Git blob: '+path+' @ '+commit);
  return m[1];
}
function sourceDiff() {
  const raw=gitText(['diff','--name-status','--no-renames','-z',baseSha,'HEAD']);
  if(!raw)return [];
  const parts=raw.split('\0');
  if(parts.pop()!==''||parts.length%2)throw new Error('Malformed source diff');
  const rows=[];
  for(let i=0;i<parts.length;i+=2) {
    if(!/^[ADMTUXB]$/.test(parts[i])||!parts[i+1])throw new Error('Unsupported source diff status');
    rows.push({status:parts[i],path:parts[i+1]});
  }
  return rows;
}
function approvedProtectedEdit(diff,changes,baseline,candidate) {
  // Strict shape: exactly one approval. v1 preserves the exact RU/EN pair;
  // v2 permits one exact RU article and its existing HTML only. No broad
  // path allowlist, globs, status exemptions or reuse against different bytes.
  const manifestBlob=treeBlob(baseSha,manifestPath);
  const manifest=JSON.parse(gitText(['cat-file','blob',manifestBlob]));
  if(!keysAre(manifest,['version','approval'])||![1,2].includes(manifest.version))
    throw new Error('Invalid trusted base manifest');
  const a=manifest.approval;
  const single=manifest.version===2;
  const count=single?1:2;
  const idPattern=single?/^OwnerGO_[0-9]{8}_PR[1-9][0-9]*$/:/^Sentinel_[0-9a-f]{32}$/;
  if(!keysAre(a,single?['id','files','outputs','requiredAssets']:['id','files','outputs'])||typeof a.id!=='string'||!idPattern.test(a.id)||
     !Array.isArray(a.files)||a.files.length!==count||!Array.isArray(a.outputs)||a.outputs.length!==count)
    throw new Error('Invalid trusted base approval');
  for(const f of a.files) {
    if(!keysAre(f,['path','beforeBlob','afterBlob'])||typeof f.path!=='string'||
       !/^src\/content\/blog\/(?:en\/)?[a-z0-9-]+\.md$/.test(f.path)||
       !fullSha(f.beforeBlob)||!fullSha(f.afterBlob)||f.beforeBlob===f.afterBlob)
      throw new Error('Invalid approved file or Git blob SHA');
  }
  const paths=a.files.map(f=>f.path);
  const ru=paths.find(p=>/^src\/content\/blog\/[a-z0-9-]+\.md$/.test(p));
  if(single) {
    if(!ru||!exactSet(paths,[ru]))throw new Error('Approval must bind one exact RU Blog file');
  } else if(!ru||!exactSet(paths,[ru,ru.replace('src/content/blog/','src/content/blog/en/')]))
    throw new Error('Approval must bind one exact RU/EN Blog pair');
  const slug=ru.slice('src/content/blog/'.length,-3);
  const expectedOutputs=single?['blog/'+slug+'/index.html']:['blog/'+slug+'/index.html','en/blog/'+slug+'/index.html'];
  if(!exactSet(a.outputs,expectedOutputs))throw new Error('Invalid approved output set');
  if(!diff.every(x=>x.status==='M')||!exactSet(diff.map(x=>x.path),paths))
    throw new Error('Source diff must match approved M-only paths exactly');
  for(const f of a.files) {
    if(treeBlob(baseSha,f.path)!==f.beforeBlob)throw new Error('Before blob mismatch: '+f.path);
    if(treeBlob('HEAD',f.path)!==f.afterBlob)throw new Error('After blob mismatch: '+f.path);
  }
  if(!exactSet(changes,a.outputs)||!a.outputs.every(p=>baseline.has(p)&&candidate.has(p)))
    throw new Error('Output diff must match approved existing HTML paths exactly');
  if(single) {
    if(!Array.isArray(a.requiredAssets)||a.requiredAssets.length!==1)throw new Error('Invalid required asset list');
    const asset=a.requiredAssets[0];
    if(!keysAre(asset,['path','blob'])||typeof asset.path!=='string'||
       !/^public\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|avif)$/i.test(asset.path)||!fullSha(asset.blob))
      throw new Error('Invalid required asset');
    if(treeBlob(baseSha,asset.path)!==asset.blob||treeBlob('HEAD',asset.path)!==asset.blob)
      throw new Error('Required asset blob mismatch');
    const page=checkPage(ru);
    if(!page||'public'+page.image!==asset.path)throw new Error('Approved hero must match required asset');
  }
  return a.id;
}
try {
  const diff=sourceDiff();
  const added=[],assets=[],unrelated=[],protectedChanged=[];
  for(const {status,path:file} of diff){
    if(/^src\/content\/(blog|cases)\//.test(file)){
      if(status==='A')added.push(file);
      else protectedChanged.push(file);
    }else if(/^public\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|avif)$/i.test(file)&&status==='A'){
      assets.push(file);
    }else if((/^src\/content\//.test(file)||/^public\//.test(file))&&status!=='A'){
      protectedChanged.push(file);
    }else unrelated.push(file);
  }
  const b=files(baseDir),c=files(currentDir);
  const changes=[...new Set([...b.keys(),...c.keys()])].filter(x=>
    !b.has(x)||!c.has(x)||!readFileSync(b.get(x)).equals(readFileSync(c.get(x)))
  ).sort();
  const pages=added.map(checkPage).filter(Boolean);
  const technical=!added.length;
  const mixedGovernance=diff.some(x=>isGovernance(x.path))&&diff.some(x=>isContent(x.path));
  if(mixedGovernance)err('Governance and content changes must be separate PRs');
  let approvedEdit=null;
  if(protectedChanged.length) {
    try {
      if(mixedGovernance)throw new Error('Candidate governance changes cannot self-authorize content');
      approvedEdit=approvedProtectedEdit(diff,changes,b,c);
    } catch(e) {
      err('Protected published file changed — explicit Owner approval required: '+protectedChanged.join(', ')+'; '+e.message);
    }
  }
  if(!technical&&unrelated.length)err('Content PR contains unrelated source changes: '+unrelated.join(', '));
  if(added.length){
    const allowed=(p)=>p==='index.html'||p==='en/index.html'||p==='rss.xml'||
      /^sitemap(?:-index|-0)?\.xml$/.test(p)||
      /^(?:en\/)?(?:blog|cases)\//.test(p)||assets.includes('public/'+p);
    for(const changed of changes)if(!allowed(changed))err('Unexpected generated output: '+changed);
    for(const p of pages)if(!changes.includes(p.route+'index.html'))err('New page missing in output diff: '+p.route);
  }
  console.log('SOURCE_DIFF_BEGIN');
  for(const {status,path} of diff)console.log('SOURCE '+status+'\t'+path);
  console.log('SOURCE_DIFF_END');
  console.log('OUTPUT_DIFF_BEGIN');
  for(const changed of changes)console.log('OUTPUT '+changed);
  console.log('OUTPUT_DIFF_END');
  console.log('QA '+(issues.length?'FAIL':'PASS')+' baseline='+b.size+
    ' candidate='+c.size+' new_pages='+added.length+' changed_outputs='+changes.length);
  if(approvedEdit&&!issues.length)console.log('APPROVED PROTECTED EDIT '+approvedEdit+' — exact trusted-base blobs and outputs verified');
  if(technical&&!issues.length)console.log('TECHNICAL PR — Claude review required');
  for(const page of pages)console.log('PAGE '+JSON.stringify(page));
}catch(e){err(String(e.message||e));}
if(issues.length){for(const issue of issues)console.error('QA FAIL: '+issue);process.exit(1);}
