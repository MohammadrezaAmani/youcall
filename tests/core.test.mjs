import test from 'node:test';import assert from 'node:assert/strict';
import {random,roomKeys,seal,open,directPair,selectedDirectPair,candidateType} from '../docs/chat-crypto.js';import {validSignal} from '../worker/src/protocol.mjs';
test('invite secret derives same room; distinct rooms and keys',async()=>{const secret=random(32),a=await roomKeys(secret),b=await roomKeys(secret),c=await roomKeys(random(32));assert.equal(a.room,b.room);assert.notEqual(a.room,c.room);const p=await seal(a.signal,'session/0',{kind:'sdp'});assert.deepEqual(await open(b.signal,'session/0',p),{kind:'sdp'});await assert.rejects(open(b.chat,'session/0',p));await assert.rejects(open(c.signal,'session/0',p));await assert.rejects(open(b.signal,'session/1',p));});
test('AES-GCM rejects tampering, random nonces',async()=>{const {chat}=await roomKeys(random(32));const a=await seal(chat,'chat',{text:'سلام'}),b=await seal(chat,'chat',{text:'سلام'});assert.notEqual(a.iv,b.iv);assert.equal((await open(chat,'chat',a)).text,'سلام');const bad={...a,data:(a.data[0]==='A'?'B':'A')+a.data.slice(1)};await assert.rejects(open(chat,'chat',bad));});
test('worker accepts encrypted signaling envelope only',async()=>{const {signal}=await roomKeys(random(32));const p=await seal(signal,'s',{kind:'sdp'});assert.equal(validSignal(JSON.stringify({t:'signal',...p})),true);assert.equal(validSignal(JSON.stringify({t:'message',text:'hello'})),false);assert.equal(validSignal(JSON.stringify({t:'signal',...p,text:'hello'})),false);assert.equal(validSignal('x'.repeat(48001)),false);});
function stats(type='srflx'){return new Map([['t',{type:'transport',selectedCandidatePairId:'p'}],['p',{type:'candidate-pair',state:'succeeded',localCandidateId:'l',remoteCandidateId:'r',currentRoundTripTime:.04}],['l',{candidateType:'host',protocol:'udp'}],['r',{candidateType:type}]]);}
test('direct path accepted; relay and unverified paths blocked',()=>{assert.equal(directPair(stats()).rtt,.04);assert.equal(directPair(stats('relay')),null);assert.equal(directPair(new Map()),null);const s=stats();s.delete('t');assert.equal(directPair(s),null);});

test('selected ICE transport fallback requires an actual non-relay pair',()=>{
 const pc=(local,remote)=>({sctp:{transport:{iceTransport:{getSelectedCandidatePair:()=>({local,remote})}}}});
 assert.equal(candidateType({candidate:'candidate:1 1 udp 1 0.0.0.0 9 typ srflx'}),'srflx');
 assert.equal(selectedDirectPair(pc({type:'host',protocol:'udp'},{type:'srflx'})).remote,'srflx');
 assert.equal(selectedDirectPair(pc({type:'host'},{type:'relay'})),null);
 assert.equal(selectedDirectPair(pc({type:'host'},{})),null);
 assert.equal(selectedDirectPair({}),null);
});
