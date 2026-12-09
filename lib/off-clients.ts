import {clientKey, clientIdentity, counted, hasAgency, parentAgency, type Transaction} from './reporting.ts';

type ActivityRow=Transaction & {client:string; isoDate?:string; source?:string; row:number};
type Movement={date:string; amount:number; source:string; row:number};
type ClientActivity={
 agency:string; username:string; lastDeposit?:Movement; lastWithdrawal?:Movement;
 deposit:number; withdrawal:number; deposits:number; withdrawals:number; transferred:boolean;
};
const day=86_400_000;
function dateNumber(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?+date:NaN;
}
function latest(previous:Movement|undefined, next:Movement){
 if(!previous||next.date>previous.date||next.date===previous.date&&
  (next.source>previous.source||next.source===previous.source&&next.row>previous.row))return next;
 return previous;
}
export function offClients(rows:readonly ActivityRow[],today:string,transfers:ReadonlySet<string>=new Set()){
 const todayNumber=dateNumber(today);
 if(!Number.isFinite(todayNumber))return [];
 const activeAgencies=new Set<string>();
 const accounts=new Map<string,ClientActivity>();
 const dates=new Map<string,number>();
 for(const row of rows){
  if((row.type!=='DEP'&&row.type!=='WDR')||!Number.isFinite(row.amount)||row.amount<=0||!hasAgency(row)||!counted(row))continue;
  const date=row.isoDate||'';
  if(!dates.has(date))dates.set(date,dateNumber(date));
  const time=dates.get(date)!;
  if(!Number.isFinite(time)||time>todayNumber)continue;
  const agency=row.agency.trim().replace(/\s+/g,' '), agencyKey=clientKey(agency);
  if(todayNumber-time<10*day)activeAgencies.add(clientKey(parentAgency(agency)));
  const username=row.client.trim(),user=clientKey(username);
  if(!user||['unassigned','-','na','n/a'].includes(user))continue;
  const key=JSON.stringify([agencyKey,user]);
  let account=accounts.get(key);
  if(!account){
   account={agency,username,deposit:0,withdrawal:0,deposits:0,withdrawals:0,transferred:false};
   accounts.set(key,account);
  }
  if(transfers.has(clientIdentity(row.agency,username)))account.transferred=true;
  const current={date,amount:row.amount,source:row.source||'',row:row.row};
  if(row.type==='DEP'){
   account.deposit+=row.amount;
   account.deposits++;
   account.lastDeposit=latest(account.lastDeposit,current);
  }else{
   account.withdrawal+=row.amount;
   account.withdrawals++;
   account.lastWithdrawal=latest(account.lastWithdrawal,current);
  }
 }
 return [...accounts.values()].flatMap(account=>{
  const lastActivity=[account.lastDeposit?.date||'',account.lastWithdrawal?.date||''].reduce((a,b)=>a>b?a:b);
  const inactiveDays=(todayNumber-dates.get(lastActivity)!)/day;
  const group=parentAgency(account.agency);
  return inactiveDays>=10&&!account.transferred?[{...account,lastActivity,inactiveDays,group,agencyActive:activeAgencies.has(clientKey(group))}]:[];
 }).sort((a,b)=>b.lastActivity.localeCompare(a.lastActivity)||a.agency.localeCompare(b.agency,undefined,{numeric:true,sensitivity:'base'})||a.username.localeCompare(b.username));
}
