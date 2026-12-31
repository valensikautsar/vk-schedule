// Cache only authorized data in memory. No private data persisted to localStorage or service worker.
export const SYNC_KINDS=['calendars','events','profiles','todos','requests','booking'];
export const emptySyncCache=()=>Object.fromEntries(SYNC_KINDS.map(k=>[k,new Map()]));
export function syncManifest(cache){
 const result=Object.fromEntries(SYNC_KINDS.map(k=>[k,Object.fromEntries([...cache[k]].map(([id,x])=>[id,x.etag]))]));
 return JSON.stringify(result).length<1800000?result:{};
}
export function mergeSyncDelta(cache,payload,reset=false){
 if(payload?.ok!==true||payload.protocol!==1)throw Error('Invalid sync response');
 const next=emptySyncCache();
 for(const kind of SYNC_KINDS){
   const p=payload[kind];if(!Array.isArray(p?.upserts)||!Array.isArray(p?.removed))throw Error('Incomplete sync response');
   const m=reset?new Map():new Map(cache[kind]);
   for(const id of p.removed)m.delete(String(id));
   for(const x of p.upserts){if(typeof x?.id!=='string'||typeof x.etag!=='string'||!x.row||typeof x.row!=='object')throw Error('Invalid delta row');m.set(x.id,{etag:x.etag,row:x.row})}
   next[kind]=m;
 }
 return next;
}
export const cacheRows=(cache,k)=>[...cache[k].values()].map(x=>x.row);
export const deltaChanged=p=>SYNC_KINDS.some(k=>p[k]?.upserts?.length||p[k]?.removed?.length);
export const utf8Size=s=>new TextEncoder().encode(s||'').byteLength;

// Phoenix Realtime 2.0 JSON-array protocol. Only invalidation messages from one RLS-protected table.
// No raw calendar tables are subscribed; normal RPC reads enforce authorization.
export function makeRealtimePulse({url,apiKey,token,enabled,onChange,onStatus,WebSocketClass=globalThis.WebSocket,clock=globalThis}){
 let socket=null,stopped=true,heartbeat=null,reconnect=null,joinDeadline=null,ref=0,joinRef=null,heartbeatRef=null,attempt=0,lastToken=null,ready=false,generation=0;
 const topic='realtime:vk-schedule-pulse';
 const later=(fn,ms)=>clock.setTimeout(fn,ms);
 function status(v){ready=v;onStatus?.(v)}
 function cleanup(){
   clock.clearTimeout(joinDeadline);clock.clearInterval(heartbeat);joinDeadline=heartbeat=null;heartbeatRef=null;
 }
 function send(event,payload={},target=topic,jref=joinRef){
   if(!socket||socket.readyState!==1)return null;const r=String(++ref);socket.send(JSON.stringify([jref,r,target,event,payload]));return r;
 }
 function schedule(){
   if(stopped||!enabled()||!WebSocketClass)return;clock.clearTimeout(reconnect);
   reconnect=later(connect,[2000,5000,10000,30000,60000][Math.min(attempt++,4)]);
 }
 function disconnect(){const ws=socket;socket=null;cleanup();status(false);if(ws){try{ws.close()}catch{}}}
 async function connect(){
   if(stopped||!enabled()||!WebSocketClass)return;
   const gen=++generation;
   try{
    const jwt=await token();if(gen!==generation||stopped||!enabled())return;
    const endpoint=new URL(url.replace(/^https:/,'wss:')+'/realtime/v1/websocket');endpoint.searchParams.set('apikey',apiKey);endpoint.searchParams.set('vsn','2.0.0');
    const ws=new WebSocketClass(endpoint.href);socket=ws;lastToken=jwt;
    ws.onopen=()=>{
      if(socket!==ws||stopped)return;
      joinRef=String(++ref);ws.send(JSON.stringify([joinRef,joinRef,topic,'phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[{event:'UPDATE',schema:'public',table:'vk_sync_pulse'}]},access_token:jwt}]));
      joinDeadline=later(()=>{if(socket===ws&&!ready)ws.close()},12000);
      heartbeat=clock.setInterval(async()=>{
        if(socket!==ws||stopped)return;if(heartbeatRef){ws.close();return}
        try{const next=await token();if(socket!==ws||stopped)return;if(next!==lastToken){send('access_token',{access_token:next});lastToken=next}heartbeatRef=send('heartbeat',{},'phoenix',null)}catch{ws.close()}
      },24000);
    };
    ws.onmessage=e=>{
      if(socket!==ws||stopped)return;
      let m;try{m=JSON.parse(e.data)}catch{return}if(!Array.isArray(m)||m.length<5)return;
      const [jr,r,t,event,p]=m;
      if(t==='phoenix'&&event==='phx_reply'&&r===heartbeatRef){heartbeatRef=null;return}
      if(t!==topic)return;
      if(event==='phx_reply'&&r===joinRef){if(p?.status==='ok'&&Array.isArray(p?.response?.postgres_changes)&&p.response.postgres_changes.length){clock.clearTimeout(joinDeadline);attempt=0;status(true);onChange?.()}else ws.close()}
      else if(event==='postgres_changes'&&ready){const d=p?.data;if(d?.schema==='public'&&d?.table==='vk_sync_pulse'&&d?.type==='UPDATE')onChange?.()}
      else if(event==='phx_error'||event==='phx_close'||(event==='system'&&p?.status==='error'))ws.close();
    };
    ws.onerror=()=>{if(socket===ws)ws.close()};
    ws.onclose=()=>{if(socket!==ws)return;socket=null;cleanup();status(false);schedule()};
   }catch{if(gen===generation){disconnect();schedule()}}
 }
 function start(){if(!WebSocketClass||!stopped)return;stopped=false;attempt=0;connect()}
 function stop(){stopped=true;generation++;clock.clearTimeout(reconnect);reconnect=null;disconnect()}
 return {start,stop,get ready(){return ready}};
}
