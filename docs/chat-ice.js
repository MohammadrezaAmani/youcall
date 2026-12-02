// Use a complete SDP for this diagnostic build, removing dependence on trickle ordering.
export function waitForIceGathering(pc,timeoutMs=15000){
 return new Promise((resolve,reject)=>{
  let timer;
  const finish=err=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);pc.removeEventListener('signalingstatechange',check);err?reject(err):resolve();};
  const check=()=>{if(pc.signalingState==='closed')finish(Error('Peer closed'));else if(pc.iceGatheringState==='complete')finish();};
  pc.addEventListener('icegatheringstatechange',check);
  pc.addEventListener('signalingstatechange',check);
  timer=setTimeout(()=>finish(Error('ICE gathering timeout')),timeoutMs);
  check();
 });
}
export function countSDPCandidates(sdp){
 const counts={host:0,srflx:0,prflx:0,relay:0,unknown:0};
 for(const line of sdp.split(/\r?\n/)){
  if(!line.startsWith('a=candidate:'))continue;
  const type=/\btyp (host|srflx|prflx|relay)\b/i.exec(line)?.[1]?.toLowerCase()||'unknown';
  counts[type]++;
 }
 return counts;
}

// The signaling payload is encrypted and authenticated; the build marker is inside it.
export const BUILD='6';
export function validatePeerDescription(value,expectedType){
 if(value?.kind!=='sdp'||value.build!==BUILD)throw Error('Peer version mismatch');
 const d=value.description;
 if(d?.type!==expectedType||typeof d.sdp!=='string')throw Error('Invalid SDP');
 const counts=countSDPCandidates(d.sdp);
 if(counts.relay||/\btyp relay\b/i.test(d.sdp))throw Error('Relay candidate not allowed');
 return counts;
}
