import {useEffect,useMemo,useState} from 'react';
import {findUtrEntries,utrKey} from '../lib/reporting';
type UtrRow={type:string,date:string,isoDate?:string,utr:string,client:string,agency:string,amount:number,row:number,source?:string,gid?:string,bank?:string};
const dateKey=(row:UtrRow)=>{
 if(row.isoDate&&/^\d{4}-\d{2}-\d{2}$/.test(row.isoDate))return row.isoDate;
 const value=row.date.trim();
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const m=value.match(/^(\d{1,2})[-/](\d{1,2}|[a-z]{3})[-/](\d{4})$/i);
 if(!m)return '';
 const month=/^\d+$/.test(m[2])?Number(m[2]):['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase())+1;
 if(month<1||month>12)return '';
 return m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
};
const money=(value:number)=>new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(value);
export default function UtrFinderReport({rows,duplicates,query,agency}:{rows:UtrRow[],duplicates:[string,UtrRow[]][],query:string,agency:string}){
 const searching=!!query.trim();
 const [page,setPage]=useState(1);
 useEffect(()=>setPage(1),[query,agency]);
 const matches=useMemo(()=>searching?findUtrEntries(rows,query):duplicates.flatMap(([,group])=>group),[rows,duplicates,query,searching]);
 const grouped=useMemo(()=>{
  const buckets=new Map<string,UtrRow[]>();
  for(const row of matches){
   if(agency!=='All agencies'&&row.agency!==agency)continue;
   const key=utrKey(row.utr),group=buckets.get(key);
   if(group)group.push(row);else buckets.set(key,[row]);
  }
  return [...buckets.entries()].map(([key,entries])=>({key,entries:entries.sort((a,b)=>dateKey(b).localeCompare(dateKey(a))||b.row-a.row)}))
   .sort((a,b)=>dateKey(b.entries[0]).localeCompare(dateKey(a.entries[0]))||a.key.localeCompare(b.key));
 },[matches,agency]);
 const visible=useMemo(()=>grouped.flatMap(group=>group.entries),[grouped]);
 // Page whole UTR groups so duplicates are never split between pages.
 const pageGroups=useMemo(()=>{
  const result:typeof grouped[]=[];let batch:typeof grouped=[],size=0;
  for(const group of grouped){
   if(size&&size+group.entries.length>50){result.push(batch);batch=[];size=0;}
   batch.push(group);size+=group.entries.length;
  }
  if(batch.length)result.push(batch);
  return result;
 },[grouped]);
 const pages=Math.max(1,pageGroups.length),current=Math.min(page,pages),shown=(pageGroups[current-1]||[]).flatMap(group=>group.entries);
 const firstRow=pageGroups.slice(0,current-1).reduce((n,batch)=>n+batch.reduce((sum,group)=>sum+group.entries.length,0),0);

 const groups=new Set(visible.map(row=>utrKey(row.utr))).size;
 const deposits=matches.filter(row=>row.type==='DEP').length,withdrawals=matches.filter(row=>row.type==='WDR').length;
 return <div className="panel"><div className="panel-head"><div><h2>{searching?'UTR search results':'Duplicate UTR finder'} <em>{searching?`${matches.length} entries`:`${groups} groups`}</em></h2>
 {searching?<p>All saved dates · DEP {deposits} · WDR {withdrawals} · Showing {visible.length} of {matches.length} entries. Includes Suspense Master and allowed refunds.</p>:<p>All dates · Suspense Master excluded. One DEP + one WDR with matching agency and username is an allowed refund. Same-side repeats and mismatches are flagged. Paste a UTR above to find every entry.</p>}
 </div></div><div className="table-wrap"><table><thead><tr>{['UTR','Date','Type','Bank','Agency','Client','Amount','Source row'].map(heading=><th key={heading}>{heading}</th>)}</tr></thead><tbody>{shown.map(row=><tr key={`${row.source}-${row.type}-${row.row}`}><td><span className="utr">{row.utr}</span></td><td>{row.date}</td><td><span className="pill">{row.type}</span></td><td>{row.bank||'—'}</td><td>{row.agency||'Awaiting agency'}</td><td>{row.client}</td><td>₹{money(row.amount)}</td><td><a href={`https://docs.google.com/spreadsheets/d/${row.source}/edit${row.gid?`#gid=${row.gid}&range=A${row.row}:K${row.row}`:''}`} target="_blank" rel="noreferrer">{row.type} · {row.row} ↗</a></td></tr>)}</tbody></table>
 {!visible.length&&<div className="empty">{searching?(matches.length?'This UTR has entries in other agencies. Select All agencies to see them.':'No entries found for this UTR.'):rows.length?'No duplicate UTRs match the selected agency.':'Connect your daily sheets to check for UTRs.'}</div>}
 </div>{pages>1&&<div className="pagination"><button disabled={current<=1} onClick={()=>setPage(current-1)}>Previous</button><span>{firstRow+1}–{firstRow+shown.length} of {visible.length} entries</span><button disabled={current>=pages} onClick={()=>setPage(current+1)}>Next</button></div>}</div>;
}
