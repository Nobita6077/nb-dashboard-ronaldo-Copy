import {indiaDate} from '../lib/reporting';
import {useEffect,useRef,useState} from 'react';
import {bankFundSourceDate,parseBankFund,type BankFund} from '../lib/bank-fund';
type Source={id:string;data:string};
export function useBankFunds(sources:Source[],role:string|undefined){
 const [records,setRecords]=useState<BankFund[]>([]),[errors,setErrors]=useState<Record<string,string>>({});
 const latest=useRef({sources,role,records});latest.current={sources,role,records};
 const dates=useRef(new Map<string,{data:string,date:string}>());
 const historyBusy=useRef(false);
 const cursor=useRef(0),active=useRef(new Set<string>()),reading=useRef(false);
 useEffect(()=>{if(!role){setRecords([]);setErrors({});return;}let disposed=false;
  const sourceDate=(source:Source)=>{const cached=dates.current.get(source.id);if(cached?.data===source.data)return cached.date;const date=bankFundSourceDate(source.data);dates.current.set(source.id,{data:source.data,date});return date;};
  async function refresh(){if(disposed||document.hidden||reading.current)return;reading.current=true;try{const response=await fetch('/api/bank-funds',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)return;const data=await response.json();if(!disposed&&Array.isArray(data))setRecords(previous=>JSON.stringify(previous)===JSON.stringify(data)?previous:data);}catch{}finally{reading.current=false;}}
  async function pull(source:Source){if(active.current.has(source.id))return;const date=sourceDate(source);if(!date)return;active.current.add(source.id);try{
   const response=await fetch('/api/bank-funds?action=fetch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:source.id}),signal:AbortSignal.timeout(45000)});
   if(!response.ok){const data=await response.json() as {error?:string};throw Error(data.error||'Bank Fund could not sync.');}
   const amount=parseBankFund(await response.text()),gid=response.headers.get('X-Summary-Gid')||'';
   const previous=latest.current.records.find(r=>r.id===source.id);if(!previous||previous.amount!==amount||previous.date!==date||previous.gid!==gid){const saved=await fetch('/api/bank-funds?action=save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:source.id,date,amount,gid}),signal:AbortSignal.timeout(15000)});if(!saved.ok)throw Error('Bank Fund could not save. Last balance retained.');}
   if(!disposed)setErrors(previous=>{if(!previous[source.id])return previous;const next={...previous};delete next[source.id];return next;});await refresh();
  }catch(error){if(!disposed)setErrors(previous=>({...previous,[source.id]:error instanceof Error?error.message:'Bank Fund sync failed.'}));}finally{active.current.delete(source.id);}}
  function importBalances(){if(disposed||document.hidden||latest.current.role==='viewer')return;const eligible=latest.current.sources.filter(source=>!!sourceDate(source));if(!eligible.length)return;const today=indiaDate();const current=eligible.filter(source=>sourceDate(source)===today);const old=eligible.filter(source=>sourceDate(source)!==today);for(const source of current)void pull(source);if(old.length&&!historyBusy.current){historyBusy.current=true;void pull(old[cursor.current++%old.length]).finally(()=>{historyBusy.current=false;});}}
  void refresh();importBalances();const readTimer=setInterval(()=>void refresh(),2000),importTimer=setInterval(importBalances,5000);const resume=()=>{if(!document.hidden){void refresh();importBalances();}};window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
  return()=>{disposed=true;clearInterval(readTimer);clearInterval(importTimer);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
 },[role,sources.map(source=>source.id).join(',')]);
 return {records,errors};
}

