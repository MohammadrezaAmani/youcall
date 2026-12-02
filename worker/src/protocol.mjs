export function validSignal(raw) {
 if(typeof raw!=='string'||raw.length>48000) return false;
 try { const p=JSON.parse(raw);return Object.keys(p).length===3&&p.t==='signal'&&typeof p.iv==='string'&&/^[A-Za-z0-9_-]{16}$/.test(p.iv)&&typeof p.data==='string'&&/^[A-Za-z0-9_-]{22,47000}$/.test(p.data); } catch {return false;}
}
