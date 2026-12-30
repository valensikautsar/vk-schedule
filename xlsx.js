import {DAYS,addDays,weekStart,monthStart,monthEnd,monthLabel,visibleOn,fmtDate,eventSummary,exportPeriod,exportMonths,compareEvents,compareAgendaEvents,calendarColor,repeatLabel,textColor} from './core.js';
const xml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const enc=new TextEncoder();
const crc=(bytes)=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
function zip(files){
 const chunks=[],central=[];let off=0;for(const [name,data] of Object.entries(files)){const n=enc.encode(name),b=typeof data==='string'?enc.encode(data):data,c=crc(b),l=new Uint8Array(30+n.length),v=new DataView(l.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,c,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);l.set(n,30);chunks.push(l,b);const h=new Uint8Array(46+n.length),w=new DataView(h.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,c,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,off,true);h.set(n,46);central.push(h);off+=l.length+b.length}
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,central.reduce((a,b)=>a+b.length,0),true);v.setUint32(16,off,true);return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const cell=(col,row,s,style=0)=>'<c r="'+String.fromCharCode(65+col)+row+'" t="inlineStr" s="'+style+'"><is><t xml:space="preserve">'+xml(s)+'</t></is></c>';
const charWidth=c=>/[MW@#%&]/.test(c)?1.25:/[ilI.,:; !'|]/.test(c)?.48:1;
function lines(s,w){let total=0;for(const para of String(s??'').split('\n')){let width=0,count=1;for(const word of para.split(/(\s+)/)){const n=Array.from(word).reduce((v,c)=>v+charWidth(c),0);if(width>0&&width+n>w){count++;width=0}if(n>w){count+=Math.floor(n/w);width=n%w}else width+=n;}total+=count}return total}
function row(r,values,styles,widths,forcedHeight){const max=Math.max(1,...values.map((s,i)=>lines(s,Math.max(5,widths[i]-3))));const ht=forcedHeight??Math.min(409,16+(max-1)*14.5);return '<row r="'+r+'" ht="'+ht+'" customHeight="1">'+values.map((s,i)=>cell(i,r,s,styles[i]||0)).join('')+'</row>'}
const sheet=(rows,widths,merge='')=>header+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.join('')+'</sheetData>'+merge+'<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1"/></worksheet>';
export function makeWorkbook(events,calendars,period){
 // Backward-compatible single-month calls from v1.x.
 if(typeof period==='string')period=exportPeriod('month',{year:period.slice(0,4),month:period.slice(5,7)});
 const all=!period.from,cs=calendars.map(c=>({...c,color:calendarColor(c)}));
 const colors=[...new Set([...cs.map(c=>c.color),'#64748b'])],styleBy=c=>Math.max(0,colors.indexOf(c))+3;
 const cal=e=>cs.find(c=>c.id===e.calendarId)||{name:'Calendar',color:'#64748b'};
 const sheets=[],widths=Array(7).fill(28),placements={count:0},months=exportMonths(period);
 for(const month of months){
   let r=1;const rows=[row(r++,[monthLabel(month),'','','','','',''],Array(7).fill(1),widths,30),row(r++,DAYS,Array(7).fill(2),widths)];
   const first=month<period.from?period.from:month,last=monthEnd(month)>period.to?period.to:monthEnd(month);
   const byDay=new Map();
   for(const e of events.filter(e=>e.startDate<=last&&e.endDate>=first)){
     let d=e.startDate>first?e.startDate:first,stop=e.endDate<last?e.endDate:last;
     for(;d<=stop;d=addDays(d,1)){if(!visibleOn(e,d))continue;
       if(++placements.count>300000)throw Error('Calendar too large. Export a shorter range or All events.');
       if(!byDay.has(d))byDay.set(d,[]);byDay.get(d).push(e);
     }
   }
   for(let d=weekStart(month);d<=monthEnd(month);d=addDays(d,7)){
     const dates=Array.from({length:7},(_,i)=>addDays(d,i));
     rows.push(row(r++,dates.map(d=>d>=first&&d<=last?d.slice(5).replace('-','/'):''),Array(7).fill(2),widths));
     const per=dates.map(d=>(byDay.get(d)||[]).sort((a,b)=>compareAgendaEvents(a,b,d))),max=Math.max(1,...per.map(a=>a.length));
     for(let j=0;j<max;j++){
       const these=per.map(a=>a[j]);
       rows.push(row(r++,these.map((e,i)=>e?(e.allDay?'All day':(e.startDate<dates[i]?'00:00':e.startTime)+'–'+(e.endDate>dates[i]?'24:00':e.endTime))+'  '+e.title+(e.location?'\n'+e.location:''):''),these.map(e=>e?styleBy(cal(e).color):0),widths));
     }
   }
   sheets.push({name:months.length===1?'Monthly Calendar':monthLabel(month),xml:sheet(rows,widths,'<mergeCells count="1"><mergeCell ref="A1:G1"/></mergeCells>')});
 }
 const listW=[13,10,10,41,24,30,13,42,...(all?[23,24,32,32]:[])];let lr=1;
 const headings=['Date','Start','End','Title','Calendar','Location','End date','Description',...(all?['Repeat','Repeat ends','Excluded dates','Recurrence rule']:[])];
 const list=[row(lr++,headings,headings.map(()=>2),listW)];
 for(const e of events.slice().sort(compareEvents)){
   const rep=e.repeat||{freq:'never'},ending=rep.freq==='never'?'':rep.end==='count'?String(rep.count)+' occurrences':rep.end==='date'?'Until '+rep.until:'No end date';
   const values=[e.startDate,e.allDay?'All day':e.startTime,e.allDay?'':e.endTime,e.title,cal(e).name,e.location||'',e.endDate,e.description||'',...(all?[repeatLabel(rep),ending,(e.excluded||[]).join(', '),JSON.stringify(rep)]:[])];
   list.push(row(lr++,values,values.map((_,i)=>i===3?styleBy(cal(e).color):0),listW));
 }
 sheets.push({name:all?'All Events':'Event List',xml:sheet(list,listW)});
 const fills='<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF24549C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FC"/><bgColor indexed="64"/></patternFill></fill>'+colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c.slice(1).toUpperCase()+'"/><bgColor indexed="64"/></patternFill></fill>').join('');
 const xf=(font,fill)=>'<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="1" xfId="0" applyAlignment="1" applyFill="1"><alignment vertical="top" wrapText="1"/></xf>';
 const dark=c=>textColor(c)==='#ffffff'?1:0;
 const styles=header+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="21"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="'+(4+colors.length)+'">'+fills+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9E2EE"/></left><right style="thin"><color rgb="FFD9E2EE"/></right><top style="thin"><color rgb="FFD9E2EE"/></top><bottom style="thin"><color rgb="FFD9E2EE"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+(3+colors.length)+'">'+xf(0,0)+xf(3,2)+xf(2,3)+colors.map((c,i)=>xf(dark(c),i+4)).join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 const files={
 '[Content_Types].xml':header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>',
 '_rels/.rels':header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':header+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map((x,i)=>'<sheet name="'+xml(x.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
 'xl/_rels/workbook.xml.rels':header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles
 };
 sheets.forEach((x,i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=x.xml);
 return zip(files);
}

// Build an account-specific workbook entirely in the browser. Defined name references
// a hidden worksheet so dropdown values can exceed Excel's inline-list limit.
export function makeImportTemplate(labels){
 const unique=[...new Set(labels.map(String))].filter(Boolean);
 const choices=['Never','Daily','Senin-Kamis','Senin-Jumat','Weekly'];
 const headings=['Tanggal','Nama Event','Waktu','Durasi (menit)','Lokasi','Pengulangan','Jumlah Pengulangan','Kalender'];
 const widths=[16,43,13,18,27,20,21,34];
 const inline=(col,r,v)=>cell(col,r,v,0);
 const listRows=Array.from({length:Math.max(1,unique.length,choices.length)},(_,i)=>'<row r="'+(i+1)+'">'+inline(0,i+1,unique[i]||'')+inline(1,i+1,choices[i]||'')+'</row>');
 const validators='<dataValidations count="2"><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Invalid calendar" error="Choose a calendar from the list." sqref="H2:H501"><formula1>CalendarChoices</formula1></dataValidation><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Invalid repetition" error="Choose a repeat option from the list." sqref="F2:F501"><formula1>RepeatChoices</formula1></dataValidation></dataValidations>';
 const sheet1=header+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData><row r="1" ht="24" customHeight="1">'+headings.map((v,i)=>cell(i,1,v,1)).join('')+'</row></sheetData>'+validators+'</worksheet>';
 const sheet2=header+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+listRows.join('')+'</sheetData></worksheet>';
 const styles=header+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF24549C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip({
 '[Content_Types].xml':header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':header+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/><sheet name="Lists" sheetId="2" state="hidden" r:id="rId2"/></sheets><definedNames><definedName name="CalendarChoices">Lists!$A$1:$A$'+Math.max(1,unique.length)+'</definedName><definedName name="RepeatChoices">Lists!$B$1:$B$5</definedName></definedNames></workbook>',
 'xl/_rels/workbook.xml.rels':header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet1,'xl/worksheets/sheet2.xml':sheet2
 });
}
