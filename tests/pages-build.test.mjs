import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {buildPages} from '../scripts/build-pages.mjs';

test('Pages release isolates all assets by commit and preserves private invite fragment',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'p2p-pages-'));
 try {
  const output=join(dir,'_site'),sha='a'.repeat(40),release=await buildPages({output,sha});
  assert.equal(release,`releases/${sha}/`);
  const root=await readFile(join(output,'index.html'),'utf8');
  assert.ok(root.includes(`launch-${sha}.js`));
  const html=await readFile(join(output,release,'index.html'),'utf8');
  assert.equal(html,await readFile('docs/index.html','utf8'));
  for(const name of ['chat-client.js','chat-bootstrap.js','chat-config.js','chat-crypto.js','chat-ice.js','style.css']) await access(join(output,release,name));
  const launch=await readFile(join(output,`launch-${sha}.js`),'utf8');
  let destination;
  runInNewContext(launch,{URL,location:{href:'https://example.github.io/chat/?v=4#key=private&worker=wss%3A%2F%2Fexample.com',hash:'#key=private&worker=wss%3A%2F%2Fexample.com',replace:url=>destination=url}});
  assert.equal(destination,`https://example.github.io/chat/${release}#key=private&worker=wss%3A%2F%2Fexample.com`);
  assert.deepEqual(JSON.parse(await readFile(join(output,'release.json'),'utf8')),{sha,path:release});
  const next=await buildPages({output,sha:'b'.repeat(40)});
  assert.notEqual(next,release);
  await assert.rejects(access(join(output,release,'index.html')));
 } finally {await rm(dir,{recursive:true,force:true});}
});
test('Pages builder rejects invalid commit IDs',async()=>{
 await assert.rejects(buildPages({sha:'../bad'}),/Git commit SHA/);
});
