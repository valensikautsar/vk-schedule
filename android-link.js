// Private WebMessagePort transferred by native Android WebView to the exact site origin.
let port=null,pendingDisconnect=false,status={paired:false,active:false},listener=()=>{};
export function androidBridge(){return !!port}
export function androidStatus(){return status}
export function onAndroidStatus(fn){listener=fn}
export function sendAndroid(type,data={}){if(!port){if(type==='disconnect')pendingDisconnect=true;return false}try{port.postMessage(JSON.stringify({type,...data}));return true}catch{return false}}
if(typeof window!=='undefined')window.addEventListener('message',e=>{
 if(e.data!=='VK_ANDROID_INIT'||!e.ports?.length||window.top!==window||!navigator.userAgent.includes('VKScheduleAndroid/'))return;
 if(e.source && e.source!==window)return;
 // The native sender has no web origin. Reject cross-origin frame messages.
 if(e.origin && e.origin!=='null' && e.origin!==window.location.origin)return;
 if(port)try{port.close()}catch{}
 port=e.ports[0];
 port.onmessage=e=>{try{const next=JSON.parse(e.data);if(next.type==='status'){status={paired:!!next.paired,active:!!next.active,exact:!!next.exact,message:String(next.message||'')};listener(status)}}catch{}};
 port.start?.();if(pendingDisconnect){pendingDisconnect=false;sendAndroid('disconnect')}window.dispatchEvent(new Event('vk-android-ready'));
});
