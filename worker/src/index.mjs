import {DurableObject} from 'cloudflare:workers';
import {validSignal} from './protocol.mjs';
export default {async fetch(request,env){
 const url=new URL(request.url); if(url.pathname==='/health') return new Response('ok');
 const m=url.pathname.match(/^\/room\/([A-Za-z0-9_-]{32})$/);
 if(!m||request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response('Not found',{status:404});
 return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(request);
}};
export class Room extends DurableObject {
 async fetch(){
  const peers=this.ctx.getWebSockets().filter(s=>s.readyState===1);
  if(peers.length>=2) return new Response('Room full',{status:409});
  const [client,server]=Object.values(new WebSocketPair());
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({count:0});
  if(peers.length===1){
   const session=crypto.randomUUID();
   for(const [i,s] of [peers[0],server].entries()) {s.serializeAttachment({count:0,session});s.send(JSON.stringify({t:'ready',role:i,session}));}
  } else server.send(JSON.stringify({t:'waiting'}));
  return new Response(null,{status:101,webSocket:client});
 }
 webSocketMessage(ws,raw){
  const a=ws.deserializeAttachment();
  if(!a?.session||!validSignal(raw)||a.count>=256){ws.close(1008,'Invalid signaling');return;}
  ws.serializeAttachment({...a,count:a.count+1});
  for(const s of this.ctx.getWebSockets()) if(s!==ws&&s.readyState===1&&s.deserializeAttachment()?.session===a.session) s.send(raw);
 }
 webSocketClose(ws){this.depart(ws);}
 webSocketError(ws){this.depart(ws);}
 depart(ws){
  const a=ws.deserializeAttachment();
  if(!a?.session) return;
  for(const s of this.ctx.getWebSockets()) if(s!==ws&&s.readyState===1&&s.deserializeAttachment()?.session===a.session){s.send(JSON.stringify({t:'left'}));}
 }
}
