const enc = new TextEncoder(), dec = new TextDecoder('utf-8', {fatal:true});
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function unb64(s) { if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1) throw Error('Invalid base64'); return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)); }
export const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
export async function roomKeys(secret) {
 const bytes=unb64(secret); if(bytes.length!==32) throw Error('Invalid invite key');
 const master=await crypto.subtle.importKey('raw',bytes,'HKDF',false,['deriveKey','deriveBits']);
 const salt=enc.encode('p2p-chat/v1');
 const derive=info=>({name:'HKDF',hash:'SHA-256',salt,info:enc.encode(info)});
 const room=b64(await crypto.subtle.deriveBits(derive('room-id'),master,192));
 const key=info=>crypto.subtle.deriveKey(derive(info),master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 return {room,signal:await key('signaling'),chat:await key('chat')};
}
export async function seal(key,scope,value) {
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(scope)},key,enc.encode(JSON.stringify(value)));
 return {iv:b64(iv),data:b64(data)};
}
export async function open(key,scope,packet) {
 const iv=unb64(packet.iv); if(iv.length!==12) throw Error('Invalid nonce');
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(scope)},key,unb64(packet.data))));
}
export function directPair(stats) {
 let pair;
 const records=[];stats.forEach(r=>records.push(r));
 for(const r of records) if(r.type==='transport'&&r.selectedCandidatePairId) {pair=stats.get(r.selectedCandidatePairId);break;}
 if(!pair) {const pairs=records.filter(r=>r.type==='candidate-pair'&&r.state==='succeeded'&&(r.selected===true||r.nominated===true));if(pairs.length===1) pair=pairs[0];}
 if(!pair||pair.state!=='succeeded') return null;
 const a=stats.get(pair.localCandidateId),b=stats.get(pair.remoteCandidateId),allowed=['host','srflx','prflx'];
 if(!allowed.includes(a?.candidateType)||!allowed.includes(b?.candidateType)) return null;
 return {local:a.candidateType,remote:b.candidateType,protocol:a.protocol||'unknown',rtt:pair.currentRoundTripTime};
}

// Older WebKit versions can omit the selected pair in getStats(). Use the
// actual ICE transport's selected pair, never an arbitrary succeeded pair.
export function candidateType(c) {
 const t=c?.type||c?.candidateType||/\btyp (host|srflx|prflx|relay)\b/i.exec(c?.candidate||'')?.[1];
 return typeof t==='string'?t.toLowerCase():null;
}
export function selectedDirectPair(pc) {
 try {
  const pair=pc.sctp?.transport?.iceTransport?.getSelectedCandidatePair?.();
  const a=candidateType(pair?.local),b=candidateType(pair?.remote),allowed=['host','srflx','prflx'];
  if(!allowed.includes(a)||!allowed.includes(b))return null;
  return {local:a,remote:b,protocol:pair.local.protocol||'unknown',rtt:undefined};
 } catch {return null;}
}
