import test from 'node:test';
import assert from 'node:assert/strict';
import {roomKeys,seal} from '../docs/chat-crypto.js';

test('client starts with configured Worker and creates an invitation on click', async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, {value:'',textContent:'',hidden:true,disabled:false,classList:{toggle(){}},addEventListener(){}});
    return elements.get(id);
  };
  globalThis.document = {getElementById:get};
  globalThis.location = {href:'https://example.github.io/p2p-chat/',hash:''};
  let ready=false, socket;
  globalThis.window = {isSecureContext:true,crypto:globalThis.crypto,RTCPeerConnection:function(){},dispatchEvent(e){ready=e.type==='chat-client-ready';}};
  globalThis.WebSocket = class {constructor(url){this.url=url;socket=this;} close(){}};
  await import('../docs/chat-client.js');
  assert.equal(ready,true);
  assert.equal(get('endpoint').value,'https://direct-p2p-chat.mr4016a1382.workers.dev');
  get('create').onclick();
  assert.equal(get('status').textContent,'در حال آماده‌سازی اتصال…');
  for(let i=0;i<100&&!socket;i++) await new Promise(r=>setTimeout(r,10));
  assert.ok(socket);
  assert.match(socket.url,/^wss:\/\/direct-p2p-chat\.mr4016a1382\.workers\.dev\/room\/[A-Za-z0-9_-]{32}$/);
  assert.equal(get('inviteBox').hidden,false);
  assert.equal(new URLSearchParams(new URL(get('invite').value).hash.slice(1)).get('key').length,43);
  assert.equal(new URL(get('invite').value).searchParams.get('v'),'6');
  socket.onerror(); // simulated unreachable worker: surface a visible error and cancel timer
  assert.match(get('error').textContent,/Worker/);
  assert.equal(get('retry').hidden,false);
  assert.match(get('diagnosticText').textContent,/Stage: signaling/);
  assert.equal(get('diagnostics').hidden,false);
  assert.equal(get('failureReport').hidden,false);
  assert.equal(get('copyFailure').hidden,false);
  assert.match(get('failureReport').textContent,/Build: v6/);
  assert.match(get('failureReport').textContent,/Failure:.*Worker/);
  // Simulate an encrypted offer from a legacy client on a second connection.
  const key=new URLSearchParams(new URL(get('invite').value).hash.slice(1)).get('key');
  const keys=await roomKeys(key);
  globalThis.RTCPeerConnection=class {close(){}};
  const oldSocket=socket;
  get('retry').onclick();
  for(let i=0;i<100&&socket===oldSocket;i++)await new Promise(r=>setTimeout(r,10));
  assert.notEqual(socket,oldSocket);
  const session='a'.repeat(36);
  socket.onmessage({data:JSON.stringify({t:'ready',role:1,session})});
  const legacy=await seal(keys.signal,`p2p-chat/v1/${session}/signal/0`,{kind:'sdp',description:{type:'offer',sdp:'v=0'}});
  socket.onmessage({data:JSON.stringify({t:'signal',...legacy})});
  for(let i=0;i<100&&!get('error').textContent.includes('نسخه دو گوشی');i++)await new Promise(r=>setTimeout(r,10));
  assert.match(get('failureReport').textContent,/Stage: peer version mismatch/);
  assert.match(get('failureReport').textContent,/Remote build: legacy or incompatible/);
  assert.equal(get('send').disabled,true);
});
