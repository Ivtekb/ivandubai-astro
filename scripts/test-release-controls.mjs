#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DEFAULT_PRODUCTION_VERIFY_TIMEOUT_MS, guardedMergeArgs, productionVerifyTimeout } from './release-control.mjs';

const root=resolve(new URL('..',import.meta.url).pathname);
const validator=join(root,'scripts/verify-content-release.mjs');
const sha='a'.repeat(40);
assert.deepEqual(guardedMergeArgs('50',sha,sha,sha),[
  'pr','merge','50','--match-head-commit',sha,'--merge'
]);
assert.throws(()=>guardedMergeArgs('50',sha,sha,'b'.repeat(40)),/changed after verification/,
  'remote HEAD change between QA and merge must reject');
assert.throws(()=>guardedMergeArgs('50',sha,'b'.repeat(40),sha),/changed after verification/,
  'local HEAD change between QA and merge must reject');
assert.equal(DEFAULT_PRODUCTION_VERIFY_TIMEOUT_MS,480000);
assert.equal(productionVerifyTimeout(undefined),480000);
assert.equal(productionVerifyTimeout('12345'),12345,'explicit production timeout override must be retained');
for(const invalid of ['abc','NaN','Infinity','0','-1',''])
  assert.equal(productionVerifyTimeout(invalid),480000,`invalid timeout ${JSON.stringify(invalid)} must use the default`);

const tmp=mkdtempSync(join(tmpdir(),'release-gate-'));
const write=(p,s)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,s);};
const git=(args,cwd)=>execFileSync('git',args,{cwd,stdio:'ignore'});
function baseRepo() {
  const repo=join(tmp,'repo');mkdirSync(repo);
  git(['init','-q'],repo);git(['config','user.email','test@example.invalid'],repo);
  git(['config','user.name','Fixture'],repo);
  write(join(repo,'site/index.html'),'<html>baseline</html>');
  write(join(repo,'src/content/blog/already-published.md'),'---\ntitle: approved\n---\n');
  write(join(repo,'src/content/projects/project-1.md'),'---\ntitle: approved project\n---\n');
  write(join(repo,'public/post-1.jpg'),'published image 1');
  write(join(repo,'public/post-28.jpg'),'published image 28');
  git(['add','.'],repo);git(['commit','-qm','baseline'],repo);
  return {repo,base:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim()};
}
function runGate(repo,base,baseDir,candidateDir) {
  return execFileSync(process.execPath,[validator,'--base-sha',base,'--base-dir',baseDir,'--current-dir',candidateDir],
    {cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']});
}
function expectFailure(fn,pattern) {
  let error;try{fn();}catch(e){error=e;}
  assert.ok(error,'expected the release gate to fail');
  assert.match(String(error.stderr||error),pattern);
}
function mkBuild(target,article=false) {
  const files={'index.html':article?'': '<html>baseline</html>'};
  if(article){
    files['blog/dubai-branded-residences/index.html']=`<html lang="ru"><head><title>Branded residences in Dubai</title><meta name="description" content="Dubai branded residences and their key features."><link rel="canonical" href="https://www.ivandubai.xyz/blog/dubai-branded-residences/"><meta property="og:image" content="/hero.jpg"><script type="application/ld+json">{"@graph":[{"@type":"Article","url":"https://www.ivandubai.xyz/blog/dubai-branded-residences/","datePublished":"2026-11-17","image":"https://www.ivandubai.xyz/hero.jpg","author":{"@id":"https://www.ivandubai.xyz/#person"}},{"@type":"Person"}]}</script></head><body><article><h1>Dubai branded residences</h1><img src="/hero.jpg" alt="Dubai residences"><p>Article</p></article></body></html>`;
    files['sitemap-0.xml']='https://www.ivandubai.xyz/blog/dubai-branded-residences/';
    files['rss.xml']='https://www.ivandubai.xyz/blog/dubai-branded-residences/';
    files['hero.jpg']='fixture';
  }
  for(const [name,content] of Object.entries(files))write(join(target,name),content);
}
try {
  const {repo,base}=baseRepo();
  const baseDir=join(tmp,'base'),technicalDir=join(tmp,'technical');
  mkBuild(baseDir);mkBuild(technicalDir);write(join(technicalDir,'index.html'),'<html>technical output</html>');
  write(join(repo,'scripts/example.mjs'),'export const technical = true;\n');
  git(['add','.'],repo);git(['commit','-qm','technical PR'],repo);
  const technical=runGate(repo,base,baseDir,technicalDir);
  assert.match(technical,/QA PASS/);assert.match(technical,/TECHNICAL PR — Claude review required/);
  assert.match(technical,/SOURCE A\tscripts\/example\.mjs/);assert.match(technical,/OUTPUT index\.html/);
  write(join(repo,'public/post-1.jpg'),'modified published image');
  git(['add','--','public/post-1.jpg'],repo);git(['commit','-qm','modify published image'],repo);
  expectFailure(()=>runGate(repo,base,baseDir,technicalDir),/Protected published file changed — explicit Owner approval required: public\/post-1\.jpg/);
  git(['rm','-q','public/post-28.jpg'],repo);git(['commit','-qm','delete published image'],repo);
  expectFailure(()=>runGate(repo,base,baseDir,technicalDir),/Protected published file changed — explicit Owner approval required:.*public\/post-28\.jpg/);
  write(join(repo,'src/content/projects/project-1.md'),'---\ntitle: modified project\n---\n');
  git(['add','--','src/content/projects/project-1.md'],repo);git(['commit','-qm','modify protected project'],repo);
  expectFailure(()=>runGate(repo,base,baseDir,technicalDir),/Protected published file changed — explicit Owner approval required:.*src\/content\/projects\/project-1\.md/);
  write(join(repo,'src/content/blog/already-published.md'),'---\ntitle: unauthorized change\n---\n');
  git(['add','--','src/content/blog/already-published.md'],repo);git(['commit','-qm','change published content'],repo);
  expectFailure(()=>runGate(repo,base,baseDir,technicalDir),/Protected published file changed — explicit Owner approval required:.*src\/content\/blog\/already-published\.md/);

  const contentRepo=join(tmp,'content-repo');mkdirSync(contentRepo);git(['init','-q'],contentRepo);
  git(['config','user.email','test@example.invalid'],contentRepo);git(['config','user.name','Fixture'],contentRepo);
  write(join(contentRepo,'site/index.html'),'<html>baseline</html>');
  write(join(contentRepo,'src/content/blog/already-published.md'),'---\ntitle: approved\n---\n');
  write(join(contentRepo,'src/content/projects/project-1.md'),'---\ntitle: approved project\n---\n');
  write(join(contentRepo,'public/post-1.jpg'),'published image 1');
  write(join(contentRepo,'public/post-28.jpg'),'published image 28');
  git(['add','.'],contentRepo);git(['commit','-qm','baseline'],contentRepo);
  const contentBase=execFileSync('git',['rev-parse','HEAD'],{cwd:contentRepo,encoding:'utf8'}).trim();
  const contentDir=join(tmp,'content-output');mkBuild(contentDir,true);
  write(join(contentRepo,'src/content/blog/dubai-branded-residences.md'),`---\ntitle: Dubai branded residences\npublishDate: 2026-11-17\nimage:\n  src: '/hero.jpg'\n  alt: 'Dubai residences'\n---\n\n![Dubai residences](/hero.jpg)\n`);
  write(join(contentRepo,'public/hero.jpg'),'fixture');
  git(['add','.'],contentRepo);git(['commit','-qm','new article'],contentRepo);
  const positive=runGate(contentRepo,contentBase,baseDir,contentDir);
  assert.match(positive,/QA PASS/);assert.match(positive,/new_pages=1/);
  assert.match(positive,/OUTPUT_DIFF_BEGIN/);
  assert.match(positive,/SOURCE A\tpublic\/hero\.jpg/,'new workflow image additions must remain allowed');
  write(join(contentRepo,'public/post-1.jpg'),'modified published image');
  git(['add','--','public/post-1.jpg'],contentRepo);git(['commit','-qm','modify published image'],contentRepo);
  expectFailure(()=>runGate(contentRepo,contentBase,baseDir,contentDir),/Protected published file changed — explicit Owner approval required: public\/post-1\.jpg/);
  git(['rm','-q','public/post-28.jpg'],contentRepo);git(['commit','-qm','delete published image'],contentRepo);
  expectFailure(()=>runGate(contentRepo,contentBase,baseDir,contentDir),/Protected published file changed — explicit Owner approval required:.*public\/post-28\.jpg/);
  write(join(contentRepo,'src/content/projects/project-1.md'),'---\ntitle: modified project\n---\n');
  git(['add','--','src/content/projects/project-1.md'],contentRepo);git(['commit','-qm','modify protected project'],contentRepo);
  expectFailure(()=>runGate(contentRepo,contentBase,baseDir,contentDir),/Protected published file changed — explicit Owner approval required:.*src\/content\/projects\/project-1\.md/);

  write(join(contentRepo,'src/content/blog/already-published.md'),'---\ntitle: changed\n---\n');
  git(['add','.'],contentRepo);git(['commit','-qm','mutate published content'],contentRepo);
  expectFailure(()=>runGate(contentRepo,contentBase,baseDir,contentDir),/Protected published file changed — explicit Owner approval required:.*src\/content\/blog\/already-published\.md/);

  const badRepo=join(tmp,'bad-content-repo');mkdirSync(badRepo);git(['init','-q'],badRepo);
  git(['config','user.email','test@example.invalid'],badRepo);git(['config','user.name','Fixture'],badRepo);
  write(join(badRepo,'site/index.html'),'<html>baseline</html>');git(['add','.'],badRepo);git(['commit','-qm','baseline'],badRepo);
  const badBase=execFileSync('git',['rev-parse','HEAD'],{cwd:badRepo,encoding:'utf8'}).trim();
  write(join(badRepo,'src/content/blog/dubai-branded-residences.md'),'---\ntitle: test\n---\n');
  write(join(badRepo,'scripts/unrelated.mjs'),'export {};');git(['add','.'],badRepo);git(['commit','-qm','mixed scope'],badRepo);
  expectFailure(()=>runGate(badRepo,badBase,baseDir,contentDir),/unrelated source changes/);

  // Owner-approved published edits: only a trusted-base approval with exact full
  // before/after blob hashes, M-only source set and unchanged output cardinality.
  const approvedPaths=['src/content/blog/approved-pair.md','src/content/blog/en/approved-pair.md'];
  const approvedOutputs=['blog/approved-pair/index.html','en/blog/approved-pair/index.html'];
  const manifestPath='release/owner-approved-edits.json';
  const before=["---\ntitle: RU approved\nimage:\n  src: '/hero.jpg'\n---\n",'---\ntitle: EN approved\n---\n'];
  const after=["---\ntitle: RU corrected\nimage:\n  src: '/hero.jpg'\n---\n",'---\ntitle: EN corrected\n---\n'];
  const hash=(repo,content)=>execFileSync('git',['hash-object','--stdin'],{cwd:repo,input:content,encoding:'utf8'}).trim();
  function correctionFixture({manifest=true,mutateApproval=()=>{},single=false}={}) {
    const repo=mkdtempSync(join(tmp,'correction-'));
    git(['init','-q'],repo);git(['config','user.email','test@example.invalid'],repo);
    git(['config','user.name','Fixture'],repo);
    approvedPaths.forEach((p,i)=>write(join(repo,p),before[i]));
    write(join(repo,'src/content/blog/unrelated.md'),'unchanged published');
    write(join(repo,'scripts/verify-content-release.mjs'),'// trusted gate fixture\n');
    write(join(repo,'.github/workflows/publish-quality-gate.yml'),'name: trusted\n');
    const paths=single?approvedPaths.slice(0,1):approvedPaths;
    const outputs=single?approvedOutputs.slice(0,1):approvedOutputs;
    const approval={version:single?2:1,approval:{
      id:single?'OwnerGO_20261225_PR84':'Sentinel_'+'a'.repeat(32),
      files:paths.map((path,i)=>({path,beforeBlob:hash(repo,before[i]),afterBlob:hash(repo,after[i])})),
      outputs:[...outputs]
    }};
    if(single){
      write(join(repo,'public/hero.jpg'),'fixture hero');
      approval.approval.requiredAssets=[{path:'public/hero.jpg',blob:hash(repo,'fixture hero')}];
    }
    mutateApproval(approval);
    const manifestText=JSON.stringify(approval,null,2);
    if(manifest)write(join(repo,manifestPath),manifestText);
    git(['add','.'],repo);git(['commit','-qm','trusted baseline'],repo);
    const base=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
    const baseDir=mkdtempSync(join(tmp,'correction-base-')),candidateDir=mkdtempSync(join(tmp,'correction-out-'));
    for(const [i,path] of outputs.entries()){
      write(join(baseDir,path),'<html>before '+i+'</html>');
      write(join(candidateDir,path),'<html>after '+i+'</html>');
    }
    write(join(baseDir,'index.html'),'unchanged');write(join(candidateDir,'index.html'),'unchanged');
    if(single){
      const url='https://www.ivandubai.xyz/blog/approved-pair/';
      write(join(candidateDir,approvedOutputs[0]),`<html lang="ru"><head><title>Approved pair</title><meta name="description" content="Approved correction"><link rel="canonical" href="${url}"><meta property="og:image" content="/hero.jpg"><script type="application/ld+json">{"@graph":[{"@type":"Article","url":"${url}","datePublished":"2026-12-25","image":"https://www.ivandubai.xyz/hero.jpg","author":{"@id":"https://www.ivandubai.xyz/#person"}},{"@type":"Person"}]}</script></head><body><article><h1>Approved correction</h1><img src="/hero.jpg" alt="Approved hero"></article></body></html>`);
      for(const dir of [baseDir,candidateDir]){
        write(join(dir,'hero.jpg'),'fixture hero');
        write(join(dir,'sitemap-0.xml'),url);
        write(join(dir,'rss.xml'),url);
      }
    }
    return {repo,base,baseDir,candidateDir,manifestText,paths};
  }
  function commitCorrection(f,mutate=()=>{}) {
    f.paths.forEach((p,i)=>write(join(f.repo,p),after[i]));
    mutate(f);
    git(['add','-A'],f.repo);git(['commit','-qm','candidate correction'],f.repo);
    return ()=>runGate(f.repo,f.base,f.baseDir,f.candidateDir);
  }
  function correctionFailure(name,pattern,mutate,options) {
    const fixture=correctionFixture(options);
    expectFailure(commitCorrection(fixture,mutate),pattern);
    console.log('APPROVED EDIT NEGATIVE PASS: '+name);
  }
  const good=correctionFixture();
  const corrected=commitCorrection(good)();
  assert.match(corrected,/QA PASS baseline=3 candidate=3 new_pages=0 changed_outputs=2/);
  assert.match(corrected,/APPROVED PROTECTED EDIT Sentinel_[a-f0-9]{32}/);
  assert.match(corrected,/TECHNICAL PR — Claude review required/);
  console.log('APPROVED EDIT POSITIVE PASS: exact trusted base, two M blobs, two HTML outputs');
  correctionFailure('candidate blob mismatch',/After blob mismatch/,f=>write(join(f.repo,approvedPaths[0]),'different candidate'));
  correctionFailure('before blob mismatch / consumed approval',/Before blob mismatch/,()=>{},
    {mutateApproval:m=>{m.approval.files[0].beforeBlob='c'.repeat(40);}});
  correctionFailure('short blob SHA',/Invalid approved file or Git blob SHA/,()=>{},
    {mutateApproval:m=>{m.approval.files[0].beforeBlob='abc123';}});
  correctionFailure('extra source',/Source diff must match approved M-only paths exactly/,f=>write(join(f.repo,'src/content/blog/unrelated.md'),'changed'));
  correctionFailure('extra added source',/Source diff must match approved M-only paths exactly/,f=>write(join(f.repo,'scripts/extra.mjs'),'export {};'));
  correctionFailure('extra output',/Output diff must match approved existing HTML paths exactly/,f=>write(join(f.candidateDir,'index.html'),'changed'));
  correctionFailure('missing output change',/Output diff must match approved existing HTML paths exactly/,f=>write(join(f.candidateDir,approvedOutputs[0]),'<html>before 0</html>'));
  correctionFailure('deleted output',/Output diff must match approved existing HTML paths exactly/,f=>rmSync(join(f.candidateDir,approvedOutputs[0])));
  correctionFailure('deleted source D',/Source diff must match approved M-only paths exactly/,f=>rmSync(join(f.repo,approvedPaths[0])));
  correctionFailure('source type change',/Source diff must match approved M-only paths exactly/,f=>{rmSync(join(f.repo,approvedPaths[0]));symlinkSync('unrelated.md',join(f.repo,approvedPaths[0]));});
  correctionFailure('source executable mode change',/Expected regular 100644 Git blob/,f=>chmodSync(join(f.repo,approvedPaths[0]),0o755));
  correctionFailure('partial source set',/Source diff must match approved M-only paths exactly/,f=>write(join(f.repo,approvedPaths[0]),before[0]));
  correctionFailure('candidate-only manifest / self-authorization',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,manifestPath),f.manifestText),{manifest:false});
  correctionFailure('manifest and content mixed',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,manifestPath),f.manifestText+'\n'));
  correctionFailure('gate and content mixed',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,'scripts/verify-content-release.mjs'),'export {};'));
  correctionFailure('workflow and content mixed',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,'.github/workflows/publish-quality-gate.yml'),'name: altered'));
  correctionFailure('no approved manifest',/Expected regular 100644 Git blob: release\/owner-approved-edits.json/,()=>{},{manifest:false});
  correctionFailure('invalid declared output set',/Invalid approved output set/,()=>{},
    {mutateApproval:m=>{m.approval.outputs[0]='index.html';}});
  correctionFailure('duplicate approved source',/Approval must bind one exact RU\/EN Blog pair/,()=>{},
    {mutateApproval:m=>{m.approval.files[1]={...m.approval.files[0]};}});
  correctionFailure('duplicate approval output',/Invalid approved output set/,()=>{},
    {mutateApproval:m=>{m.approval.outputs[1]=m.approval.outputs[0];}});
  // Re-use the actual successfully applied fixture as the next trusted base:
  // a later edit/reversion no longer matches the old before blob.
  good.base=execFileSync('git',['rev-parse','HEAD'],{cwd:good.repo,encoding:'utf8'}).trim();
  approvedPaths.forEach((p,i)=>write(join(good.repo,p),before[i]));
  git(['add','-A'],good.repo);git(['commit','-qm','attempt to reuse consumed approval'],good.repo);
  expectFailure(()=>runGate(good.repo,good.base,good.baseDir,good.candidateDir),/Before blob mismatch/);
  console.log('APPROVED EDIT NEGATIVE PASS: actual post-application base replay');
  

  // v2 must allow only a single exact RU edit without weakening v1 checks.
  const singleGood=correctionFixture({single:true});
  const singleResult=commitCorrection(singleGood)();
  assert.match(singleResult,/QA PASS baseline=5 candidate=5 new_pages=0 changed_outputs=1/);
  assert.match(singleResult,/APPROVED PROTECTED EDIT OwnerGO_20261225_PR84/);
  console.log('SINGLE EDIT POSITIVE PASS: exact trusted base, one M blob, one RU HTML output');
  const singleFailure=(name,pattern,mutate,mutateApproval)=>correctionFailure('v2 '+name,pattern,mutate,{single:true, ...(mutateApproval?{mutateApproval}: {})});
  singleFailure('wrong after',/After blob mismatch/,f=>write(join(f.repo,approvedPaths[0]),'wrong'));
  singleFailure('wrong before',/Before blob mismatch/,()=>{},m=>m.approval.files[0].beforeBlob='c'.repeat(40));
  singleFailure('additional EN edit',/Source diff must match approved M-only paths exactly/,f=>write(join(f.repo,approvedPaths[1]),after[1]));
  singleFailure('additional output',/Output diff must match approved existing HTML paths exactly/,f=>write(join(f.candidateDir,'index.html'),'changed'));
  singleFailure('missing output',/Output diff must match approved existing HTML paths exactly/,f=>write(join(f.candidateDir,approvedOutputs[0]),'<html>before 0</html>'));
  singleFailure('deleted output',/Output diff must match approved existing HTML paths exactly/,f=>rmSync(join(f.candidateDir,approvedOutputs[0])));
  singleFailure('deleted source',/Source diff must match approved M-only paths exactly/,f=>rmSync(join(f.repo,approvedPaths[0])));
  singleFailure('symlink',/Source diff must match approved M-only paths exactly/,f=>{rmSync(join(f.repo,approvedPaths[0]));symlinkSync('unrelated.md',join(f.repo,approvedPaths[0]));});
  singleFailure('executable mode',/Expected regular 100644 Git blob/,f=>chmodSync(join(f.repo,approvedPaths[0]),0o755));
  singleFailure('mixed manifest',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,manifestPath),f.manifestText+'\n'));
  singleFailure('mixed workflow',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,'.github/workflows/publish-quality-gate.yml'),'name: altered'));
  singleFailure('wrong locale',/Approval must bind one exact RU Blog file/,()=>{},m=>m.approval.files[0].path=approvedPaths[1]);
  singleFailure('unrelated output declaration',/Invalid approved output set/,()=>{},m=>m.approval.outputs[0]='index.html');
  singleFailure('required asset wrong blob',/Required asset blob mismatch/,()=>{},m=>m.approval.requiredAssets[0].blob='c'.repeat(40));
  singleFailure('required asset missing',/Expected regular 100644 Git blob/,()=>{},m=>m.approval.requiredAssets[0].path='public/missing.jpg');
  singleFailure('asset edit mixed',/Source diff must match approved M-only paths exactly/,f=>write(join(f.repo,'public/hero.jpg'),'changed'));
  singleFailure('SEO hero mismatch',/Visible image missing|OG image inconsistent|No visible article body|Approved hero must match/,f=>write(join(f.candidateDir,approvedOutputs[0]),'<html>invalid</html>'));
  singleFailure('additional manifest key',/Invalid trusted base approval/,()=>{},m=>m.approval.unexpected=true);
  singleFailure('version mismatch',/Invalid trusted base approval/,()=>{},m=>m.version=1);
  singleFailure('unknown version',/Invalid trusted base manifest/,()=>{},m=>m.version=3);
  singleFailure('two source declarations',/Invalid trusted base approval/,()=>{},m=>m.approval.files.push({...m.approval.files[0]}));
  correctionFailure('v2 candidate-only manifest',/Governance and content changes must be separate PRs/,f=>write(join(f.repo,manifestPath),f.manifestText),{single:true,manifest:false});
  singleGood.base=execFileSync('git',['rev-parse','HEAD'],{cwd:singleGood.repo,encoding:'utf8'}).trim();
  write(join(singleGood.repo,approvedPaths[0]),before[0]);
  git(['add','-A'],singleGood.repo);git(['commit','-qm','attempt to replay single approval'],singleGood.repo);
  expectFailure(()=>runGate(singleGood.repo,singleGood.base,singleGood.baseDir,singleGood.candidateDir),/Before blob mismatch/);
  console.log('SINGLE EDIT NEGATIVE PASS: actual post-application base replay');

  const parityDir=join(tmp,'parity');mkdirSync(join(parityDir,'dist'),{recursive:true});
  write(join(parityDir,'dist/index.html'),'production-ready');
  const preload=join(parityDir,'mock-vercel.mjs');
  write(preload,`let count=0;\nconst realTimeout=globalThis.setTimeout;\nglobalThis.fetch=async()=>new Response(++count===1?'building':'production-ready',{status:200});\nglobalThis.setTimeout=(fn)=>realTimeout(fn,0);\n`);
  const waiting=execFileSync(process.execPath,['--import',preload,join(root,'scripts/verify-live-parity.mjs')],{
    cwd:parityDir,encoding:'utf8',env:{...process.env,PRODUCTION_VERIFY_TIMEOUT_MS:'480000'}
  });
  assert.match(waiting,/Waiting for exact Vercel deployment: 1 files not yet identical/);
  assert.match(waiting,/PRODUCTION PASS 1\/1 files byte-identical; attempts=2/);
  console.log('RELEASE CONTROL TESTS PASS: protected files in both modes; exact trusted-base edit, negative scope and replay tests; allowed new content+image; timeout fallback; SHA race guard; parity wait.');
} finally { rmSync(tmp,{recursive:true,force:true}); }
