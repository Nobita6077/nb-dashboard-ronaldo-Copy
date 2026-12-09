import {useMemo,useState} from 'react';
import {offClients} from '../lib/off-clients';
import {reportWorkbook} from '../lib/bonus-export';
import {clientKey} from '../lib/reporting';

type Props={rows:Parameters<typeof offClients>[0]; today:string; ready:boolean; transferred:ReadonlySet<string>};
const pageSize=50;
const formatter=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const money=(n:number)=>formatter.format(n);
const headings=['Agency group','Original branch','Username','Inactive days','Last activity','Last deposit date','Last deposit amount','Last WDR date','Last WDR amount','Total deposit','Deposit count','Total WDR','WDR count','Total transactions'];
export default function OffClientReport({rows,today,ready,transferred}:Props){
 const [agency,setAgency]=useState(''),[status,setStatus]=useState('all'),[search,setSearch]=useState(''),[page,setPage]=useState(1);
 const inactive=useMemo(()=>ready?offClients(rows,today,transferred):[],[ready,rows,today,transferred]);
 const byStatus=useMemo(()=>inactive.filter(c=>status==='all'||c.agencyActive===(status==='active')),[inactive,status]);
 const branches=useMemo(()=>[...new Map(byStatus.map(c=>[clientKey(c.group),c.group])).entries()],[byStatus]);
 const results=useMemo(()=>byStatus.filter(c=>(!agency||clientKey(c.group)===agency)&&clientKey(c.username).includes(clientKey(search))),[byStatus,agency,search]);
 const pages=Math.max(1,Math.ceil(results.length/pageSize)),current=Math.min(page,pages),start=(current-1)*pageSize;
 function downloadExcel(){
  const records=results.map(c=>[c.group,c.agency,c.username,c.inactiveDays,c.lastActivity,c.lastDeposit?.date??'',c.lastDeposit?.amount??'',c.lastWithdrawal?.date??'',c.lastWithdrawal?.amount??'',c.deposit,c.deposits,c.withdrawal,c.withdrawals,c.deposits+c.withdrawals]);
  const period=`As of ${today} IST · ${status==='all'?'All agency statuses':status==='active'?'Active agencies':'Non-active agencies'} · ${branches.find(([key])=>key===agency)?.[1]??'All agencies'}`;
  const bytes=reportWorkbook('Off Client',headings,records,period);
  const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');link.href=url;link.download=`NB-Off-Client-${today}.xlsx`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className="panel">
  <div className="panel-head"><div><h2>Off Client <em>{results.length}</em></h2><p>Inactive for 10+ days · IST · Totals and counts cover all saved history.</p><p>An agency group is active if any of its branches had a deposit or withdrawal today or in the previous 9 days.</p></div></div>
  <div className="filters">
   <select aria-label="Agency status" value={status} onChange={e=>{setStatus(e.target.value);setAgency('');setPage(1)}}><option value="all">All agency statuses</option><option value="active">Active agency</option><option value="inactive">Non-active agency</option></select>
   <select aria-label="Agency group" value={agency} onChange={e=>{setAgency(e.target.value);setPage(1)}}><option value="">All agencies</option>{branches.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
   <div className="search"><input aria-label="Search username" placeholder="Search username" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/></div>
   <button type="button" disabled={!ready||!results.length} onClick={downloadExcel}>Download Excel</button>
  </div>
  <div className="table-wrap"><table><thead><tr>{headings.map(heading=><th key={heading}>{heading}</th>)}</tr></thead>
   <tbody>{results.slice(start,start+pageSize).map(c=><tr key={JSON.stringify([clientKey(c.agency),clientKey(c.username)])}><td>{c.group}</td><td>{c.agency}</td><td><b>{c.username}</b></td><td>{c.inactiveDays}</td><td>{c.lastActivity}</td><td>{c.lastDeposit?.date||'—'}</td><td>{c.lastDeposit?money(c.lastDeposit.amount):'—'}</td><td>{c.lastWithdrawal?.date||'—'}</td><td>{c.lastWithdrawal?money(c.lastWithdrawal.amount):'—'}</td><td>{money(c.deposit)}</td><td>{c.deposits}</td><td>{money(c.withdrawal)}</td><td>{c.withdrawals}</td><td>{c.deposits+c.withdrawals}</td></tr>)}</tbody>
  </table>{!results.length&&<div className="empty">{ready?'No clients match these filters.':'Waiting for saved data…'}</div>}</div>
  {results.length>pageSize&&<div className="pagination"><button disabled={current<=1} onClick={()=>setPage(current-1)}>Previous</button><span>{start+1}–{Math.min(start+pageSize,results.length)} of {results.length} clients</span><button disabled={current>=pages} onClick={()=>setPage(current+1)}>Next</button></div>}
 </div>;
}
