// Private browser session only; password is never retained here.
export function sessionFromAuth(raw,now=Date.now()){
 const expiresAt=Number(raw?.expiresAt)||(Number(raw?.expires_at)?Number(raw.expires_at)*1000:now+Number(raw?.expires_in)*1000);
 if(typeof raw?.access_token!=='string'||!raw.access_token||typeof raw?.refresh_token!=='string'||!raw.refresh_token||
    typeof raw?.user?.id!=='string'||!raw.user.id||!Number.isFinite(expiresAt)||expiresAt<=0)throw Error('Invalid authentication session');
 return {access_token:raw.access_token,refresh_token:raw.refresh_token,expiresAt,user:{id:raw.user.id}};
}
export class SessionEnded extends Error{constructor(message='Your session has ended. Please sign in again.'){super(message);this.name='SessionEnded'}}
export function makeSessionStore({key,local,tab,locks,refresh,now=Date.now}){
 let current=null,mode='memory',committed=false,pending=null,generation=0;
 const box=m=>m==='local'?local:m==='tab'?tab:null;
 const read=m=>{try{const json=box(m)?.getItem(key);return json?sessionFromAuth(JSON.parse(json),now()):null}catch{return null}};
 const remove=m=>{try{box(m)?.removeItem(key)}catch{}};
 const write=()=>{if(!committed||mode==='memory'||!current)return;try{const target=box(mode);if(!target)throw Error('Storage unavailable');target.setItem(key,JSON.stringify(current));}catch{mode='memory'}};
 function adopt(){
   if(!current)throw new SessionEnded();
   if(committed&&mode!=='memory'){
     const latest=read(mode);
     if(!latest||latest.user.id!==current.user.id)throw new SessionEnded('Your sign-in changed in another tab. Please reopen the calendar.');
     current=latest;
   }
   return current;
 }
 function begin(raw,remember=true){
   generation++;pending=null;current=sessionFromAuth(raw,now());mode=remember?'local':'tab';committed=false;return current;
 }
 function commit(){
   if(!current)return false;
   // Only once the server has authorized the account, replace a previous browser login.
   remove(mode==='local'?'tab':'local');committed=true;write();return mode!=='memory';
 }
 function restore(){
   generation++;pending=null;
   const t=read('tab'),l=t?null:read('local');current=t||l;mode=t?'tab':l?'local':'memory';committed=!!current;
   return current;
 }
 async function token(force=false){
   const first=adopt();
   if(!force&&first.expiresAt>now()+30000)return first.access_token;
   if(pending)return pending;
   const gen=generation,initialAccess=first.access_token;
   const run=async()=>{
     if(gen!==generation)throw new SessionEnded();
     const old=adopt();
     if(old.expiresAt>now()+30000&&(!force||old.access_token!==initialAccess))return old.access_token;
     const raw=await refresh(old.refresh_token);
     if(gen!==generation||!current)throw new SessionEnded();
     if(committed&&mode!=='memory'){
       const fresh=read(mode);
       if(!fresh||fresh.user.id!==old.user.id)throw new SessionEnded();
       // If another tab refreshed while no Web Locks API was available, prefer its new pair
       // only when it has already changed. Normally Web Locks serialize this entire section.
       if(fresh.refresh_token!==old.refresh_token&&fresh.refresh_token!==raw.refresh_token){current=fresh;return current.access_token}
     }
     const next=sessionFromAuth({...raw,user:raw.user||old.user},now());
     if(next.user.id!==old.user.id)throw new SessionEnded();
     current=next;write();return current.access_token;
   };
   const job=mode==='local'&&committed&&locks?.request?locks.request(key,{mode:'exclusive'},run):run();
   pending=Promise.resolve(job).finally(()=>{if(gen===generation)pending=null});
   return pending;
 }
 function clear({saved=true}={}){
   const old=current,oldMode=mode;generation++;current=null;pending=null;committed=false;mode='memory';
   if(saved&&old&&oldMode!=='memory'){
     const stored=read(oldMode);
     if(stored?.user.id===old.user.id)remove(oldMode);
   }
   return old;
 }
 return {begin,commit,restore,token,clear,get current(){return current},get mode(){return mode},get committed(){return committed},readLocal:()=>read('local')};
}
