import test from 'node:test';
import assert from 'node:assert/strict';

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
  socket.onerror(); // simulated unreachable worker: surface a visible error and cancel timer
  assert.match(get('error').textContent,/Worker/);
  assert.equal(get('retry').hidden,false);
  assert.match(get('diagnosticText').textContent,/Stage: signaling/);
  assert.equal(get('diagnostics').hidden,false);
  assert.equal(get('failureReport').hidden,false);
  assert.equal(get('copyFailure').hidden,false);
  assert.match(get('failureReport').textContent,/Build: v4/);
  assert.match(get('failureReport').textContent,/Failure:.*Worker/);
});
