import {WORKER_URL,STUN_SERVERS} from './chat-config.js?v=5';
import {random,roomKeys,seal,open,directPair,selectedDirectPair,candidateType} from './chat-crypto.js?v=5';
import {waitForIceGathering,countSDPCandidates} from './chat-ice.js?v=5';
const $=id=>document.getElementById(id);
let secret='',keys,endpoint='',active=null,epoch=0;
const status=(text,online=false)=>{$('status').textContent=text;$('status').classList.toggle('online',online);};
function enable(v){$('message').disabled=!v;$('send').disabled=!v;}
function workerURL(value){const u=new URL(value);if(!['https:','wss:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('آدرس HTTPS ریشه Worker را وارد کنید.');return `wss://${u.host}`;}
function inviteURL(){const u=new URL(location.href);u.search='';u.hash=new URLSearchParams({key:secret,worker:endpoint});return u.href;}
function showInvite(){ $('invite').value=inviteURL();$('inviteBox').hidden=false; }
function resetSession(){epoch++;const s=active;active=null;if(s){clearTimeout(s.timeout);clearInterval(s.poll);s.ws?.close();s.dc?.close();s.pc?.close();}enable(false);$('route').textContent='—';$('rtt').textContent='—';$('signalState').textContent='قطع';}
function fail(text){if(active){active.diag.failure=text;renderDiagnostics(active);}resetSession();$('details').hidden=true;$('create').disabled=false;$('join').disabled=false;$('retry').disabled=false;status('اتصال برقرار نیست');$('setup').hidden=false;$('retry').hidden=!secret;$('newRoom').hidden=!secret;$('error').textContent=text;$('failureReport').hidden=false;$('failureReport').textContent=$('diagnosticText').textContent||'Build: v5 / No active session';$('copyFailure').hidden=false;}
function renderDiagnostics(s){
 const d=s.diag, pc=s.pc;
 $('diagnostics').hidden=false;
 const counts=side=>['host','srflx','prflx','unknown'].map(t=>`${t}: ${d[side][t]||0}`).join(' | ');
 $('diagnosticText').textContent=[`Build: v5`, `WebSocket before cleanup: ${['connecting','open','closing','closed'][s.ws?.readyState]||'unknown'}`, `Failure: ${d.failure||'none'}`,`ICE: ${pc?.iceConnectionState||'new'} / gathering: ${pc?.iceGatheringState||'new'}`,`Peer: ${pc?.connectionState||'unknown'} / Data: ${s.dc?.readyState||'none'}`,`SDP: local ${d.localSDP?'yes':'no'} / remote ${d.remoteSDP?'yes':'no'}`,`STUN configuration: ${STUN_SERVERS.join(', ')}`,`Local (events): ${counts('local')}`,`Remote (trickle): ${counts('remote')}`,`Local SDP candidates: ${JSON.stringify(d.localSDPCounts||{})}`,`Remote SDP candidates: ${JSON.stringify(d.remoteSDPCounts||{})}`,`STUN: ${d.errors.join(', ')||'no reported error'}`,`Direct verified: ${s.pathOK?'yes':'no'} / Auth: ${s.hello&&s.ack?'yes':'no'}`,`Stage: ${d.stage}`].join('\n');
}
function stage(s,value,caption){if(!current(s))return;s.diag.stage=value;if(caption&&!s.connected)status(caption);renderDiagnostics(s);}
function countCandidate(s,side,candidate){const t=candidateType(candidate)||'unknown';s.diag[side][t]=(s.diag[side][t]||0)+1;renderDiagnostics(s);}
function current(s){return active===s&&s.epoch===epoch;}
function requireCurrent(s){if(!current(s))throw Error('Session replaced');}
function addMessage(text,mine,id){const el=document.createElement('div');el.className='bubble'+(mine?' mine':'');el.dir='auto';el.append(document.createTextNode(text));const meta=document.createElement('span');meta.className='meta';meta.textContent=new Intl.DateTimeFormat('fa-IR',{hour:'2-digit',minute:'2-digit'}).format(new Date())+(mine?' · ✓':'');el.append(meta);$('messages').append(el);$('messages').scrollTop=$('messages').scrollHeight;return meta;}
function scope(s,kind,role){return `p2p-chat/v1/${s.session}/${kind}/${role}`;}
async function sendSignal(s,value){const packet=await seal(keys.signal,scope(s,'signal',s.role),value);requireCurrent(s);if(s.ws.readyState!==WebSocket.OPEN)throw Error('Signaling socket closed');s.ws.send(JSON.stringify({t:'signal',...packet}));}
function signal(s,value){s.sigOut=s.sigOut.then(()=>sendSignal(s,value)).catch(()=>{if(current(s)&&!s.connected){if(value.kind==='ice'&&s.dc?.readyState==='open')return;stage(s,'signaling send failed');fail('ارسال اطلاعات اتصال ناموفق بود.');}});return s.sigOut;}
async function sendData(s,value){const packet=await seal(keys.chat,scope(s,'data',s.role),value);requireCurrent(s);if(s.dc.readyState!=='open'||s.dc.bufferedAmount>262144)throw Error('Channel unavailable');s.dc.send(JSON.stringify(packet));}
function enqueueData(s,value){const task=s.dataOut.then(()=>sendData(s,value));s.dataOut=task.catch(()=>{});return task;}
async function checkPath(s){let result=null;try{result=directPair(await s.pc.getStats());}catch{}if(!result)result=selectedDirectPair(s.pc); requireCurrent(s);if(result){$('route').textContent=`${result.protocol.toUpperCase()} · ${result.local} ↔ ${result.remote}`;$('rtt').textContent=Number.isFinite(result.rtt)?`${Math.round(result.rtt*1000)} ms`:'—';}return result;}
async function verify(s){for(let i=0;i<30;i++){if(!current(s))return false;if(await checkPath(s))return true;await new Promise(r=>setTimeout(r,150));}return false;}
function ready(s){if(!current(s)||s.connected||!s.pathOK||!s.hello||!s.ack)return;s.connected=true;stage(s,'connected');clearTimeout(s.timeout);status('آنلاین · اتصال مستقیم',true);$('setup').hidden=true;enable(true);s.ws.close(1000,'Direct channel established');s.poll=setInterval(async()=>{if(!current(s))return;try{if(!await checkPath(s))fail('مسیر مستقیم دیگر قابل تأیید نیست.');}catch{if(current(s))fail('بررسی مسیر اتصال ناموفق بود.');}},2500);}
function setChannel(s,dc){if(s.dc||dc.label!=='chat-v1'){dc.close();return;}s.dc=dc;renderDiagnostics(s);
 const opened=async()=>{if(s.openStarted||!current(s))return;s.openStarted=true;stage(s,'verify direct path','کانال باز شد؛ در حال تأیید مسیر مستقیم…');try{if(!await verify(s)){if(current(s))fail('مسیر مستقیم قابل تأیید نیست. هیچ پیامی ارسال نشد.');return;}s.pathOK=true;stage(s,'authenticate','در حال تأیید رمزنگاری طرف مقابل…');s.challenge=random(18);await enqueueData(s,{kind:'hello',challenge:s.challenge});ready(s);}catch{if(current(s))fail('تأیید اتصال ناموفق بود.');}};
 dc.onopen=opened;
 dc.onmessage=event=>{s.dataIn=s.dataIn.then(async()=>{requireCurrent(s);if(typeof event.data!=='string'||event.data.length>40000)throw Error('Invalid packet');const p=JSON.parse(event.data);if(s.seenData.has(p.iv))throw Error('Replay');const v=await open(keys.chat,scope(s,'data',1-s.role),p);requireCurrent(s);s.seenData.add(p.iv);
  if(v.kind==='hello'&&typeof v.challenge==='string'&&/^[\w-]{24}$/.test(v.challenge)&&!s.hello){s.hello=true;await enqueueData(s,{kind:'hello-ack',challenge:v.challenge});ready(s);return;}
  if(v.kind==='hello-ack'&&v.challenge===s.challenge&&!s.ack){s.ack=true;ready(s);return;}
  if(!s.connected)throw Error('Not authenticated');
  if(v.kind==='message'&&typeof v.text==='string'&&v.text.length>0&&v.text.length<=4000&&typeof v.id==='string'&&/^[\w-]{24}$/.test(v.id)){if(!s.received.has(v.id)){s.received.add(v.id);addMessage(v.text,false,v.id);}await enqueueData(s,{kind:'receipt',id:v.id});return;}
  if(v.kind==='receipt'&&s.pending.has(v.id)){const meta=s.pending.get(v.id);meta.textContent=meta.textContent.replace('✓','✓✓');s.pending.delete(v.id);return;}
  throw Error('Invalid message');
 }).catch(()=>{if(current(s))fail('اعتبارسنجی پیام یا اتصال ناموفق بود.');});};
 dc.onclose=()=>{if(current(s))fail('ارتباط مستقیم قطع شد. برای ادامه هر دو نفر دوباره متصل شوید.');};dc.onerror=()=>{if(current(s))fail('خطای کانال مستقیم.');};if(dc.readyState==='open')void opened();
}
async function negotiate(s){s.pc=new RTCPeerConnection({iceServers:STUN_SERVERS.map(urls=>({urls})),iceTransportPolicy:'all',bundlePolicy:'max-bundle'});
 stage(s,'gathering candidates','در حال کشف مسیرهای شبکه…');
 s.pc.onicecandidate=e=>{if(!current(s))return;if(e.candidate&&e.candidate.candidate){const c=e.candidate;if(candidateType(c)==='relay'){fail('مسیر Relay مجاز نیست.');return;}countCandidate(s,'local',c);}else renderDiagnostics(s);};
 s.pc.onicecandidateerror=e=>{if(!current(s))return;const entry=`${String(e.url||'STUN').replace(/[^a-zA-Z0-9.:-]/g,'').slice(0,100)} (${e.errorCode||'unknown'})`;if(!s.diag.errors.includes(entry))s.diag.errors.push(entry);renderDiagnostics(s);};
 s.pc.onicegatheringstatechange=()=>{if(current(s))renderDiagnostics(s);};
 s.pc.oniceconnectionstatechange=()=>{if(!current(s))return;const state=s.pc.iceConnectionState;if(state==='failed'){stage(s,'ICE failed');fail('ICE نتوانست مسیر مستقیم پیدا کند. جزئیات اتصال را بررسی کنید.');return;}if(!s.openStarted&&state==='checking')stage(s,'ICE checking','در حال آزمایش مسیرهای مستقیم…');else if(!s.openStarted&&['connected','completed'].includes(state))stage(s,'ICE connected','مسیر شبکه پیدا شد؛ در حال باز کردن کانال…');else renderDiagnostics(s);};
 s.pc.ondatachannel=e=>setChannel(s,e.channel);
 s.pc.onconnectionstatechange=()=>{if(!current(s))return;const state=s.pc.connectionState;renderDiagnostics(s);if(state==='failed'||state==='closed'){stage(s,`peer ${state}; ICE ${s.pc.iceConnectionState}`);fail(s.pc.iceConnectionState==='failed'?'ICE مسیر مستقیم پیدا نکرد.':'اتصال WebRTC ناموفق شد؛ گزارش مرحله اتصال را بررسی کنید.');return;}if(state==='disconnected'&&s.connected){enable(false);status('در حال بررسی اتصال…');}if(state==='connected'&&s.connected){enable(true);status('آنلاین · اتصال مستقیم',true);}};
 if(s.role===0){setChannel(s,s.pc.createDataChannel('chat-v1',{ordered:true}));await s.pc.setLocalDescription(await s.pc.createOffer());await sendDescription(s);}
}
async function sendDescription(s){
 stage(s,'waiting for full ICE gathering','در حال جمع‌آوری کامل مسیرهای شبکه…');
 try{await waitForIceGathering(s.pc,15000);}catch(err){if(current(s)){stage(s,'ICE gathering timeout');fail('جمع‌آوری مسیرهای ICE در ۱۵ ثانیه کامل نشد.');}throw err;}
 requireCurrent(s);
 const {type,sdp}=s.pc.localDescription;
 s.diag.localSDPCounts=countSDPCandidates(sdp);
 if(s.diag.localSDPCounts.relay)throw Error('Relay candidate not allowed');
 stage(s,'sending full SDP','در حال تبادل مسیرهای کامل اتصال…');
 await signal(s,{kind:'sdp',description:{type,sdp}});
 requireCurrent(s);s.diag.localSDP=true;renderDiagnostics(s);
}
async function handleSignal(s,p){requireCurrent(s);if(p.t==='waiting'){status('منتظر ورود نفر دوم…');return;}
 if(p.t==='ready'){if(s.session||![0,1].includes(p.role)||typeof p.session!=='string'||!/^[-a-f0-9]{36}$/.test(p.session))throw Error('Invalid ready');s.role=p.role;s.session=p.session;status('در حال برقراری ارتباط مستقیم…');clearTimeout(s.timeout);s.timeout=setTimeout(()=>{if(current(s)&&!s.connected)fail('زمان اتصال مستقیم تمام شد. گزارش تشخیص را بررسی کنید و در صورت نیاز اینترنت دیگری را امتحان کنید.');},65000);await negotiate(s);return;}
 if(p.t==='left'){if(!s.pc)fail('طرف مقابل خارج شد.');return;}
 if(p.t!=='signal'||!s.pc||s.seenSignal.has(p.iv))throw Error('Invalid signaling');const v=await open(keys.signal,scope(s,'signal',1-s.role),p);requireCurrent(s);s.seenSignal.add(p.iv);
 if(v.kind==='sdp'){if(s.pc.remoteDescription||v.description?.type!==(s.role===1?'offer':'answer')||typeof v.description.sdp!=='string'||/\btyp relay\b/i.test(v.description.sdp))throw Error('Invalid SDP');await s.pc.setRemoteDescription(v.description);s.diag.remoteSDP=true;s.diag.remoteSDPCounts=countSDPCandidates(v.description.sdp);renderDiagnostics(s);for(const c of s.remoteCandidates.splice(0))await s.pc.addIceCandidate(c);if(s.role===1){await s.pc.setLocalDescription(await s.pc.createAnswer());await sendDescription(s);}return;}
 if(v.kind==='ice'&&typeof v.candidate?.candidate==='string'&&!/\btyp relay\b/i.test(v.candidate.candidate)){countCandidate(s,'remote',v.candidate);if(s.pc.remoteDescription)await s.pc.addIceCandidate(v.candidate);else s.remoteCandidates.push(v.candidate);return;}throw Error('Invalid signaling payload');
}
async function connect(){resetSession();status('در حال آماده‌سازی اتصال…');$('create').disabled=true;$('join').disabled=true;$('retry').disabled=true;$('error').textContent='';$('diagnostics').hidden=true;$('diagnosticText').textContent='';$('failureReport').hidden=true;$('copyFailure').hidden=true;$('retry').hidden=true;$('newRoom').hidden=true;const e=epoch;try{endpoint=workerURL($('endpoint').value);if(!secret)throw Error('لینک دعوت نامعتبر است.');keys=await roomKeys(secret);if(e!==epoch)return;$('create').disabled=false;$('join').disabled=false;$('retry').disabled=false;showInvite();$('create').hidden=true;$('join').hidden=true;$('endpoint').readOnly=true;
 const s={diag:{local:{},remote:{},errors:[],stage:'signaling',localSDP:false,remoteSDP:false},epoch,role:null,session:null,pc:null,dc:null,connected:false,pathOK:false,hello:false,ack:false,remoteCandidates:[],seenSignal:new Set(),seenData:new Set(),received:new Set(),pending:new Map(),sigIn:Promise.resolve(),sigOut:Promise.resolve(),dataIn:Promise.resolve(),dataOut:Promise.resolve()};active=s;
 status('در حال اتصال به هماهنگ‌کننده…');$('signalState').textContent='در حال اتصال';s.ws=new WebSocket(`${endpoint}/room/${keys.room}`);s.timeout=setTimeout(()=>{if(current(s))fail('Worker در ۱۵ ثانیه پاسخ نداد؛ دسترسی اینترنت به آدرس Worker را بررسی کنید.');},15000);
 s.ws.onopen=()=>{if(!current(s))return;clearTimeout(s.timeout);$('signalState').textContent='متصل';status('منتظر ورود نفر دوم…');s.timeout=setTimeout(()=>{if(current(s)&&!s.connected)fail('زمان انتظار تمام شد؛ دوباره متصل شوید.');},300000);};s.ws.onmessage=event=>{s.sigIn=s.sigIn.then(()=>handleSignal(s,JSON.parse(event.data))).catch(err=>{if(current(s)&&!s.connected){stage(s,`signaling error: ${err?.name||'Error'}`);fail('هماهنگی یا اعتبارسنجی اتصال ناموفق بود.');}});};
 s.ws.onclose=()=>{if(!current(s))return;$('signalState').textContent='قطع';if(!s.pc&&!s.connected)fail('هماهنگ‌کننده در دسترس نیست یا اتاق پر است.');else if(!s.connected){s.diag.stage+=' / signaling closed';renderDiagnostics(s);}};s.ws.onerror=()=>{if(current(s)&&!s.pc)fail('اتصال به Worker ناموفق بود.');};
 }catch(err){if(e===epoch)fail(err.message||'خطا در اتصال');}}
$('create').onclick=()=>{try{if(!window.isSecureContext||!window.crypto?.subtle||!window.RTCPeerConnection)throw Error('این مرورگر از WebRTC و رمزنگاری در HTTPS پشتیبانی نمی‌کند؛ صفحه را در Safari باز کنید.');secret=random(32);connect();}catch(err){fail(err.message||'ساخت گفت‌وگو ناموفق بود.');}};$('join').onclick=connect;$('retry').onclick=connect;
$('newRoom').onclick=()=>{resetSession();$('failureReport').hidden=true;$('copyFailure').hidden=true;$('diagnostics').hidden=true;secret='';keys=undefined;history.replaceState(null,'',location.pathname);$('endpoint').readOnly=false;$('create').hidden=false;$('join').hidden=true;$('inviteBox').hidden=true;$('retry').hidden=true;$('newRoom').hidden=true;$('error').textContent='';$('messages').querySelectorAll('.bubble').forEach(el=>el.remove());status('آماده اتصال');};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('invite').value);$('copy').textContent='کپی شد';setTimeout(()=>$('copy').textContent='کپی لینک دعوت',1500);}catch{$('invite').select();$('error').textContent='لینک را دستی کپی کنید.';}};
$('copyFailure').onclick=async()=>{try{await navigator.clipboard.writeText($('failureReport').textContent);$('copyFailure').textContent='گزارش کپی شد';}catch{$('failureReport').focus();}};
$('copyDiagnostics').onclick=async()=>{try{await navigator.clipboard.writeText($('diagnosticText').textContent);$('copyDiagnostics').textContent='گزارش کپی شد';}catch{$('error').textContent='از گزارش اتصال اسکرین‌شات بگیرید.';}};
$('detailsBtn').onclick=()=>$('details').hidden=!$('details').hidden;$('disconnect').onclick=()=>{$('details').hidden=true;fail('اتصال به درخواست شما قطع شد.');};
$('composer').onsubmit=async ev=>{ev.preventDefault();const s=active,text=$('message').value.trim();if(!s?.connected||!text||text.length>4000||$('send').disabled)return;$('send').disabled=true;try{if(!await checkPath(s))throw Error('Not direct');const id=random(18);const meta=addMessage(text,true,id);s.pending.set(id,meta);try{await enqueueData(s,{kind:'message',id,text});}catch(err){meta.textContent=meta.textContent.replace('✓','!');s.pending.delete(id);throw err;}if($('message').value.trim()===text)$('message').value='';}catch{if(current(s))fail('ارسال ناموفق بود؛ مسیر مستقیم را بررسی کنید.');}finally{if(current(s)&&s.connected)$('send').disabled=false;}};
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!$('send').disabled){e.preventDefault();if(typeof $('composer').requestSubmit==='function')$('composer').requestSubmit();else $('send').click();}});
try{const p=new URLSearchParams(location.hash.slice(1));$('endpoint').value=p.get('worker')||WORKER_URL;if(p.has('key')){secret=p.get('key');$('create').hidden=true;$('join').hidden=false;status('دعوت خصوصی دریافت شد');}if(!window.isSecureContext||!window.crypto?.subtle||!window.RTCPeerConnection)throw Error('مرورگر یا HTTPS پشتیبانی نمی‌شود.');}catch(e){fail(e.message);}

window.dispatchEvent(new Event('chat-client-ready'));
