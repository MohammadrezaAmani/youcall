import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForIceGathering,countSDPCandidates,BUILD,validatePeerDescription} from '../docs/chat-ice.js';
import {STUN_SERVERS} from '../docs/chat-config.js';
class PC extends EventTarget{iceGatheringState='gathering';signalingState='stable';}
test('diagnostic uses only verified Google STUN, never TURN',()=>assert.deepEqual(STUN_SERVERS,['stun:stun.l.google.com:19302']));
test('waits for complete gathering and handles already complete',async()=>{const pc=new PC();let done=false;const task=waitForIceGathering(pc,1000).then(()=>done=true);await Promise.resolve();assert.equal(done,false);pc.iceGatheringState='complete';pc.dispatchEvent(new Event('icegatheringstatechange'));await task;assert.equal(done,true);await waitForIceGathering(pc,10);});
test('rejects timed-out or closed gathering',async()=>{const pc=new PC();await assert.rejects(waitForIceGathering(pc,5),/timeout/);const other=new PC();const task=waitForIceGathering(other,1000);other.signalingState='closed';other.dispatchEvent(new Event('signalingstatechange'));await assert.rejects(task,/closed/);});
test('counts SDP candidate types without exposing addresses',()=>{const sdp='v=0\r\na=candidate:1 1 udp 1 test.local 1234 typ host\r\na=candidate:2 1 udp 1 192.0.2.1 2345 typ srflx\r\na=candidate:3 1 udp 1 192.0.2.2 3456 typ relay\r\n';assert.deepEqual(countSDPCandidates(sdp),{host:1,srflx:1,prflx:0,relay:1,unknown:0});});

test('requires matching build on authenticated SDP and rejects old trickle',()=>{
 const description={type:'offer',sdp:'v=0\r\na=candidate:1 1 udp 1 192.0.2.1 2345 typ srflx\r\n'};
 assert.equal(validatePeerDescription({kind:'sdp',build:BUILD,description},'offer').srflx,1);
 assert.throws(()=>validatePeerDescription({kind:'sdp',description},'offer'),/version/);
 assert.throws(()=>validatePeerDescription({kind:'sdp',build:'5',description},'offer'),/version/);
 assert.throws(()=>validatePeerDescription({kind:'ice',build:BUILD},'offer'),/version/);
 assert.throws(()=>validatePeerDescription({kind:'sdp',build:BUILD,description},'answer'),/Invalid SDP/);
});
test('versioned SDP still rejects relay candidates',()=>{
 assert.throws(()=>validatePeerDescription({kind:'sdp',build:BUILD,description:{type:'answer',sdp:'a=candidate:1 1 udp 1 192.0.2.1 2345 typ relay\r\n'}},'answer'),/Relay/);
});
