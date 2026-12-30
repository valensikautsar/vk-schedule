import {makeEvent, validDate, dateFrom, iso, weekday, minuteKey, keyDate, keyTime, repeatLabel} from './core.js';
export const IMPORT_HEADERS=['Tanggal','Nama Event','Waktu','Durasi (menit)','Lokasi','Pengulangan','Jumlah Pengulangan','Kalender'];
export const IMPORT_CHOICES=['Never','Daily','Senin-Kamis','Senin-Jumat','Weekly'];
const cellText=v=>String(v??'').trim();
const norm=v=>cellText(v).toLowerCase().normalize('NFKC').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
const empty=r=>r.every(v=>cellText(v)==='');
const cleanHeader=v=>norm(v).replace(/[^a-z0-9]/g,'');
const aliases=[['tanggal','date','startdate'],['namaevent','event','title','nama','eventname','judul'],['waktu','time','starttime','jammulai'],['durasimenit','durasi','duration','durationminutes','menit'],['lokasi','location'],['pengulangan','repeat','recurrence'],['jumlahpengulangan','count','occurrences','repeatcount']];
export function parseDelimited(input){
 const raw=input.replace(/^\uFEFF/,'');
 const first=raw.split(/\r?\n/,1)[0];const sep=first.includes('\t')?'\t':first.includes(';')&&!first.includes(',')?';':',';
 let rows=[],row=[],value='',quoted=false;
 for(let i=0;i<raw.length;i++){const c=raw[i];
  if(quoted){if(c==='"'){if(raw[i+1]==='"'){value+='"';i++}else quoted=false}else value+=c;continue}
  if(c==='"'&&value===''){quoted=true;continue}
  if(c===sep){row.push(value);value='';continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&raw[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value='';continue}
  value+=c;
 }
 if(quoted)throw Error('Unclosed quoted CSV field.');
 if(value||row.length){row.push(value);rows.push(row)}
 return rows;
}
function asDate(v,date1904=false){
 let s=cellText(v),d;
 if(/^\d{4}-\d{2}-\d{2}$/.test(s))d=s;
 else if(/^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(s)){const [day,mon,year]=s.split(/[-/.]/);d=year+'-'+mon.padStart(2,'0')+'-'+day.padStart(2,'0')}
 else if(/^\d+(?:\.0+)?$/.test(s)&&Number(s)>=0&&Number(s)<100000){d=iso(new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Number(s)*86400000))}
 if(!d||!validDate(d)||d<'2000-01-01'||d>'2100-12-31')throw Error('Tanggal tidak valid (YYYY-MM-DD atau DD/MM/YYYY).');
 return d;
}
function asTime(v){
 let s=norm(v);
 if(typeof v==='number'&&v>=0&&v<1){const m=Math.round(v*1440);if(m<1440)return keyTime(m)}
 if(/^\d{1,2}[:.]\d{2}(?::00)?$/.test(s)){const [hh,mm]=s.split(/[:.]/).map(Number);if(hh<24&&mm<60)return String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0')}
 if(/^0(?:\.\d+)?$/.test(s)){const m=Math.round(Number(s)*1440);if(m>=0&&m<1440)return keyTime(m)}
 if(/^\d{1,2}$/.test(s)&&Number(s)<24)return s.padStart(2,'0')+':00';
 throw Error('Waktu tidak valid (HH:MM, misalnya 07:30).');
}
function recurrence(mode,count,date){
 const k=norm(mode).replace(/\s*-\s*/g,'-');
 const c=cellText(count)===''?null:Number(count);
 let r;
 if(!k||['never','tidak','tidak berulang','none'].includes(k)){if(c!==null&&c!==1)throw Error('Untuk Never, jumlah pengulangan harus 1 atau kosong.');return {freq:'never',interval:1,end:'never'}}
 const n=c??7;if(!Number.isInteger(n)||n<1||n>10000)throw Error('Jumlah pengulangan harus bilangan bulat 1–10000.');
 if(['daily','harian','setiap hari'].includes(k))r={freq:'daily'};
 else if(['weekly','mingguan','setiap minggu'].includes(k))r={freq:'weekly'};
 else if(['senin-kamis','mon-thu','monday-thursday'].includes(k)){if(![1,2,3,4].includes(weekday(date)))throw Error('Tanggal awal harus Senin, Selasa, Rabu, atau Kamis.');r={freq:'custom',unit:'week',days:[1,2,3,4]}}
 else if(['senin-jumat','mon-fri','monday-friday','weekday','every weekday'].includes(k)){if(![1,2,3,4,5].includes(weekday(date)))throw Error('Tanggal awal harus Senin–Jumat.');r={freq:'weekday'}}
 else throw Error('Pengulangan tidak dikenal. Pilih Never, Daily, Senin-Kamis, Senin-Jumat, atau Weekly.');
 return {...r,interval:1,end:'count',count:n};
}
export function importRows(rows,calendarId,{date1904=false,resolveCalendar}={}){
 let idx=rows.findIndex(r=>!empty(r));if(idx<0)throw Error('File kosong.');
 const head=rows[idx].map(cleanHeader);const map=aliases.map(a=>head.findIndex(h=>a.includes(h)));
 if(map.some(x=>x<0))throw Error('Header tidak cocok. Gunakan template yang disediakan (7 atau 8 kolom) yang disediakan.');
 const calendarCol=head.findIndex(h=>['kalender','calendar','destinationcalendar','kalendertujuan'].includes(h));
 let events=[],warnings=[],meta=[],nonempty=0;
 for(let i=idx+1;i<rows.length;i++){const row=rows[i];if(empty(row))continue;nonempty++;if(nonempty>500)throw Error('Maksimal 500 baris per impor.');
  try{const [d,t,w,du,l,r,n]=map.map(j=>row[j]??'');if([d,t,w,du,l,r,n].some(v=>['[Formula tidak didukung]','[Excel error]'].includes(v)))throw Error('Gunakan nilai biasa, bukan formula atau error Excel.');const title=cellText(t),location=cellText(l);if(!title||title.length>240)throw Error('Nama event wajib (maksimal 240 karakter).');if(location.length>240)throw Error('Lokasi maksimal 240 karakter.');
   const date=asDate(d,date1904),startTime=asTime(w),minutes=Number(du);
   if(!Number.isInteger(minutes)||minutes<1||minutes>525600)throw Error('Durasi wajib berupa menit, bilangan bulat positif.');
   const end=minuteKey(date,startTime)+minutes,endDate=keyDate(end);if(endDate>'2100-12-31')throw Error('Tanggal selesai melewati 2100.');
   const target=calendarCol>=0?cellText(row[calendarCol]):'';if(target&&!resolveCalendar)throw Error('Kalender harus divalidasi oleh akun aktif.');const destination=target?resolveCalendar(target):calendarId;
   const repeat=recurrence(r,n,date);const ev=makeEvent(date,destination,{title,location,startTime,endTime:keyTime(end),endDate,repeat});
   events.push(ev);meta.push({row:i+1,repeat:repeatLabel(repeat),count:repeat.freq==='never'?1:repeat.count});
  }catch(err){warnings.push('Baris '+(i+1)+': '+err.message)}
 }
 return {events,warnings,meta,format:'table'};
}
const decoder=new TextDecoder('utf-8');
const xmlDecode=s=>String(s??'').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,(_,n)=>n[0]==='#'?String.fromCodePoint(n[1]==='x'?parseInt(n.slice(2),16):Number(n.slice(1))):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[n]));
const attrs=s=>Object.fromEntries([...s.matchAll(/([\w:.-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1],xmlDecode(m[2])]));
const texts=s=>[...s.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m=>xmlDecode(m[1])).join('');
const tagVal=(s,tag)=>xmlDecode(s.match(new RegExp('<(?:\\w+:)?'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:\\w+:)?'+tag+'>'))?.[1]??'');
async function unzipXlsx(buffer){
 const b=new Uint8Array(buffer),dv=new DataView(b.buffer,b.byteOffset,b.byteLength);let e=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
 if(e<0)throw Error('File XLSX rusak atau bukan XLSX.');
 const total=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);if(total>2000)throw Error('XLSX terlalu kompleks.');
 const files=new Map();
 for(let i=0;i<total;i++){if(p+46>b.length||dv.getUint32(p,true)!==0x02014b50)throw Error('ZIP XLSX tidak valid.');
  const flags=dv.getUint16(p+8,true),method=dv.getUint16(p+10,true),size=dv.getUint32(p+20,true),plain=dv.getUint32(p+24,true),nl=dv.getUint16(p+28,true),ex=dv.getUint16(p+30,true),co=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
  if(p+46+nl+ex+co>b.length)throw Error('ZIP XLSX tidak lengkap.');const name=decoder.decode(b.slice(p+46,p+46+nl));p+=46+nl+ex+co;
  files.set(name,{flags,method,size,plain,off});
 }
 let cumulative=0;return async name=>{const x=files.get(name);if(!x)return null;
  if(x.flags&1||x.plain>10000000||(cumulative+=x.plain)>20000000||x.off+30>b.length||dv.getUint32(x.off,true)!==0x04034b50)throw Error('XLSX terenkripsi atau terlalu besar.');
  const start=x.off+30+dv.getUint16(x.off+26,true)+dv.getUint16(x.off+28,true);if(start+x.size>b.length)throw Error('XLSX tidak lengkap.');
  const bytes=b.subarray(start,start+x.size);let out;
  if(x.method===0)out=bytes;
  else if(x.method===8){if(typeof DecompressionStream==='undefined')throw Error('Browser tidak mendukung XLSX. Gunakan CSV.');const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let chunks=[],n=0;while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>x.plain||n>10000000){await reader.cancel();throw Error('Ukuran hasil XLSX tidak valid.')}chunks.push(value)}out=new Uint8Array(n);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}}
  else throw Error('Kompresi XLSX tidak didukung. Gunakan CSV.');
  if(out.length!==x.plain)throw Error('Ukuran hasil XLSX tidak valid.');return decoder.decode(out);
 };
}
function sheetRows(xml,shared){
 const rows=[];let last=0;
 for(const r of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)){
  const rn=Number(attrs(r[1]).r)||last+1;if(rn<1||rn>10000)throw Error('Terlalu banyak baris dalam worksheet.');last=rn;const row=[];let col=0;
  for(const c of (r[2]||'').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)){
   const a=attrs(c[1]),body=c[2]||'',letters=a.r?.match(/^[A-Z]+/i)?.[0];if(letters)col=[...letters.toUpperCase()].reduce((n,s)=>n*26+s.charCodeAt(0)-64,0)-1;
   if(col>100)continue;
   if(/<(?:\w+:)?f(?:\s|>)/.test(body)){row[col++]='[Formula tidak didukung]';continue}
   const val=tagVal(body,'v');row[col++]=a.t==='s'?shared[Number(val)]??'':a.t==='inlineStr'?texts(body):a.t==='e'?'[Excel error]':(!a.t||a.t==='n')&&val!==''?Number(val):val;
  }
  rows[rn-1]=Array.from({length:row.length},(_,i)=>row[i]??'');
 }
 return Array.from({length:rows.length},(_,i)=>rows[i]||[]);
}
export async function parseXlsx(buffer,calendarId,options={}){
 const get=await unzipXlsx(buffer),book=await get('xl/workbook.xml'),rels=await get('xl/_rels/workbook.xml.rels');
 if(!book||!rels)throw Error('Struktur workbook XLSX tidak didukung.');
 const first=book.match(/<(?:\w+:)?sheet\b([^>]*)\/?\s*>/);if(!first)throw Error('Workbook tidak memiliki worksheet.');
 const sheetId=attrs(first[1])['r:id'];const relation=[...rels.matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?\s*>/g)].map(m=>attrs(m[1])).find(a=>a.Id===sheetId);
 if(!relation||relation.TargetMode==='External')throw Error('Worksheet pertama tidak tersedia.');
 const path=relation.Target.startsWith('/')?relation.Target.slice(1):'xl/'+relation.Target.replace(/^\.\//,'');
 if(path.includes('..')||!path.startsWith('xl/'))throw Error('Lokasi worksheet tidak didukung.');
 const xml=await get(path);if(!xml)throw Error('Worksheet tidak ditemukan.');
 const sst=await get('xl/sharedStrings.xml'),shared=sst?[...sst.matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m=>texts(m[1])):[];
 const date1904=/date1904=["'](?:1|true)["']/.test(book);
 return importRows(sheetRows(xml,shared),calendarId,{...options,date1904});
}
export const parseCsv=(text,calendarId,options={})=>importRows(parseDelimited(text),calendarId,options);
