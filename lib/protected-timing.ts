import {csv} from './sheets.ts';
export type TimingRecord={id:string,source:string,date:string,agency:string,client:string,amount:number,originalAmount?:number,startAt:string|null,endAt:string|null,utr:string,status:string,row:number};
export function validTimingUtr(value:string){const v=value.trim().replace(/^'/,'');return /^[a-z0-9]+$/i.test(v)&&(v.match(/\d/g)||[]).length>=6}
export function indiaTimestamp(value:string){const v=value.trim();if(!v)return null;const iso=v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?)(Z|[+-]\d{2}:\d{2})?$/);if(!iso)return null;const parsed=Date.parse(iso[1]+'T'+iso[2]+(iso[3]||'+05:30'));return Number.isFinite(parsed)?new Date(parsed).toISOString():null}
export function parseTimingRecords(text:string,source:string):TimingRecord[]{const rows=csv(text),h=rows.shift()||[];const required=['Record ID','Source date','Agency','Client','Amount','Amount recorded at','UTR recorded at','UTR','Status','Source row'];for(const name of required)if(!h.includes(name))throw Error('Protected timing header missing: '+name);const get=(r:string[],name:string)=>r[h.indexOf(name)]||'';const ids=new Set<string>();return rows.filter(r=>r.some(Boolean)).map(r=>{const id=get(r,'Record ID').trim();if(!id||ids.has(id))throw Error('Missing or duplicate timing Record ID. Previous history retained.');ids.add(id);const raw=get(r,'Source date'),m=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),date=m?`${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`:raw.slice(0,10);const rawAmount=get(r,'Amount'),parsedAmount=Number(rawAmount.replace(/[,₹\s]/g,'')),cleared=get(r,'Status').trim().toUpperCase()==='AMOUNT CLEARED';if(!Number.isFinite(parsedAmount)&&!cleared)throw Error('Invalid protected amount at source row '+get(r,'Source row')+'. Previous history retained.');const amount=Number.isFinite(parsedAmount)?parsedAmount:0;return {id,source,date,agency:get(r,'Agency'),client:get(r,'Client'),amount,startAt:indiaTimestamp(get(r,'Amount recorded at')),endAt:indiaTimestamp(get(r,'UTR recorded at')),utr:get(r,'UTR'),status:get(r,'Status'),row:Number(get(r,'Source row'))||0}})}
export function timingElapsed(r:TimingRecord){if(!r.startAt||!r.endAt||!validTimingUtr(r.utr))return null;const n=(Date.parse(r.endAt)-Date.parse(r.startAt))/60000;return Number.isFinite(n)&&n>=0?n:null}
export function timingDisplay(value:string|null){return value?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(value)):''}
export function protectedReportRows(records:TimingRecord[]){return records.filter(r=>!(r.status==='AMOUNT CLEARED'&&r.amount===0&&!r.startAt&&!r.endAt)).map(r=>({...r,type:'WDR',isoDate:r.date,bonus:0,amount:r.status==='AMOUNT CLEARED'?(r.originalAmount??r.amount):r.amount,recordId:r.id,protectedTiming:true,recordedStartAt:r.startAt,masterTime:timingDisplay(r.startAt),bankerTime:validTimingUtr(r.utr)?timingDisplay(r.endAt):'',durationMinutes:timingElapsed(r)}))}
export function applyProtectedTiming<T extends {type:string,source?:string,recordId?:string}>(rows:T[],records:TimingRecord[]){const index=new Map(records.map(r=>[r.source+':'+r.id,r]));return rows.map(r=>{if(r.type!=='WDR')return r;const saved=index.get(r.source+':'+r.recordId);return {...r,protectedTiming:true,recordedStartAt:saved?.startAt||null,masterTime:saved?timingDisplay(saved.startAt):'',bankerTime:saved&&validTimingUtr(saved.utr)?timingDisplay(saved.endAt):'',durationMinutes:saved?timingElapsed(saved):null}})}

type SheetTimingInput={type:string;source?:string;recordId?:string;row?:number;date?:string;isoDate?:string;utr?:string;masterTime?:string;bankerTime?:string;durationMinutes?:number|null};
// Sheet clocks are India time, independent of the browser/device timezone.
export function sheetClockTimestamp(date:string,time:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const m=time.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);if(!m)return null;
 let hour=Number(m[1]);const minute=Number(m[2]),second=Number(m[3]||0);
 if(minute>59||second>59||hour>23||m[4]&&(hour<1||hour>12))return null;
 if(m[4])hour=hour%12+(m[4].toUpperCase()==='PM'?12:0);
 const value=`${date}T${String(hour).padStart(2,'0')}:${m[2]}:${String(second).padStart(2,'0')}+05:30`,parsed=Date.parse(value);
 return Number.isFinite(parsed)?new Date(parsed).toISOString():null;
}
export function applyAvailableTiming<T extends SheetTimingInput>(rows:T[],records:TimingRecord[]){
 const index=new Map(records.map(record=>[record.source+':'+record.id,record]));
 return rows.map(row=>{
  if(row.type!=='WDR')return {...row,timingSource:'missing' as const,timingComplete:false};
  // Protected history can override a sheet clock only on a stable source + ID match.
  const saved=row.recordId?index.get(row.source+':'+row.recordId):undefined;
  const date=row.isoDate||row.date||'',sheetStart=sheetClockTimestamp(date,row.masterTime||''),sheetEnd=sheetClockTimestamp(date,row.bankerTime||'');
  const protectedStart=saved?.startAt||null,protectedEnd=saved?.endAt&&validTimingUtr(saved.utr)?saved.endAt:null;
  const validUtr=validTimingUtr(String(row.utr||'')),start=protectedStart||sheetStart;
  return {...row,protectedTiming:!!protectedStart,recordedStartAt:start,timingSource:(protectedStart?'protected':start||protectedEnd||validUtr&&sheetEnd?'sheet':'missing') as 'protected'|'sheet'|'missing',timingComplete:!!protectedEnd||validUtr,
   masterTime:protectedStart?timingDisplay(protectedStart):sheetStart?(row.masterTime||'').trim():'',
   bankerTime:protectedEnd?timingDisplay(protectedEnd):validUtr&&sheetEnd?(row.bankerTime||'').trim():'',
   durationMinutes:protectedStart&&protectedEnd&&saved?timingElapsed(saved):typeof row.durationMinutes==='number'&&Number.isFinite(row.durationMinutes)?row.durationMinutes:null};
 });
}
// Live WDR rows plus retained protected records for rows deleted from the sheet.
// Never join by username/amount/row number, which can belong to another withdrawal.
export function timingReportRows<T extends SheetTimingInput>(rows:T[],records:TimingRecord[]){
 const live=applyAvailableTiming(rows,records).filter(row=>row.type==='WDR').map(row=>({...row,date:row.isoDate||row.date||'',isoDate:row.isoDate||row.date||''}));
 const present=new Set(live.filter(row=>row.recordId).map(row=>row.source+':'+row.recordId));
 const retained=protectedReportRows(records).filter(row=>!present.has(row.source+':'+row.recordId)).map(row=>({...row,timingSource:'protected' as const,timingComplete:!!row.bankerTime}));
 return [...live,...retained];
}
