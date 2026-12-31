// Original VK Schedule alarm assets; playback is local to each open device.
export const ALARM_SOUNDS=Object.freeze([
 ['aurora','Aurora','VK_Aurora.mp3'],
 ['crystal','Crystal Chime','VK_Crystal_Chime.mp3'],
 ['zen','Zen Pulse','VK_Zen_Pulse.mp3'],
 ['royal','Royal Bell','VK_Royal_Bell.mp3'],
 ['digital','Digital Alert','VK_Digital_Alert.mp3'],
 ['off','Off',null]
]);
export function alarmSound(value){return ALARM_SOUNDS.find(row=>row[0]===value)||ALARM_SOUNDS[0]}
export function alarmVolume(value){const n=Number(value);return value==null||!Number.isFinite(n)?65:Math.round(Math.max(0,Math.min(100,n)))}
export function makeAlarmPlayer({Audio=globalThis.AudioContext||globalThis.webkitAudioContext,load=globalThis.fetch,timer=setTimeout,cancel=clearTimeout}={}){
 let ctx=null,source=null,gain=null,timeout=null,serial=0;
 const cache=new Map();
 function stop(){++serial;if(timeout!==null)cancel(timeout);timeout=null;if(source){source.onended=null;try{source.stop()}catch{}try{source.disconnect()}catch{}source=null}if(gain){try{gain.disconnect()}catch{}gain=null}}
 function unlock(){if(!Audio)return Promise.resolve(false);try{ctx||=new Audio();return (ctx.state==='running'?Promise.resolve():ctx.resume()).then(()=>ctx.state==='running').catch(()=>false)}catch{return Promise.resolve(false)}}
 async function buffer(file){if(!cache.has(file)){const pending=(async()=>{const r=await load(new URL(file,import.meta.url));if(!r.ok)throw Error('Sound unavailable');return ctx.decodeAudioData(await r.arrayBuffer())})();cache.set(file,pending);pending.catch(()=>{if(cache.get(file)===pending)cache.delete(file)})}return cache.get(file)}
 async function play(value,volume,repeat=false){
  stop();const token=serial, file=alarmSound(value)[2],v=alarmVolume(volume)/100;
  if(!file||!v)return true;
  // Never wait indefinitely on a suspended autoplay context. Unlock via gesture first.
  if(!ctx||ctx.state!=='running')return false;
  try{
   const data=await buffer(file);if(token!==serial)return true;
   function next(){if(token!==serial||ctx.state!=='running')return;source=ctx.createBufferSource();gain=ctx.createGain();source.buffer=data;gain.gain.value=v;source.connect(gain);gain.connect(ctx.destination);source.onended=()=>{try{source?.disconnect();gain?.disconnect()}catch{}source=gain=null;if(repeat&&token===serial)timeout=timer(()=>{timeout=null;try{next()}catch{stop()}},1700)};source.start()}
   next();return true;
  }catch{if(token===serial)stop();return false}
 }
 return {unlock,play,stop};
}
