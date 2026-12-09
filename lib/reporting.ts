export type Transaction={type:string,amount:number,bonus:number,agency:string,revBonus?:number};
export function hasAgency(r:Transaction){return !!r.agency?.trim()&&!['unassigned','-','na','n/a'].includes(r.agency.trim().toLowerCase())}
export function isExcludedAgency(r:Transaction){const name=(r.agency||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');return ['suspensemaster','dispute','disputebank','disputemaster','disputermaster','disputesmaster','disputedmaster'].includes(name)||/^other(?:branch|barnch|brach|brnach)h[ia]s(?:a+)?b/.test(name)}
export function reportStatus(r:Transaction){return isExcludedAgency(r)?'Excluded agency':r.type==='DEP'&&!hasAgency(r)?'Awaiting agency':'Included in totals'}
export function counted(r:Transaction){return reportStatus(r)==='Included in totals'}
export function bonusContribution(r:Transaction){return r.type==='DEP'?r.bonus:r.type==='WDR'?-Math.abs(r.revBonus??r.bonus??0):0}
export function bonusBreakdown(rows:Transaction[]){let deposit=0,withdrawal=0;for(const r of rows){if(!counted(r))continue;if(r.type==='DEP')deposit+=r.bonus;else if(r.type==='WDR')withdrawal+=Math.abs(r.revBonus??r.bonus??0)}return {deposit,withdrawal,net:deposit-withdrawal}}
export function totals(rows:Transaction[]){const rs=rows.filter(counted);const dep=rs.filter(r=>r.type==='DEP').reduce((a,r)=>a+r.amount,0),wdr=rs.filter(r=>r.type==='WDR').reduce((a,r)=>a+r.amount,0),bonus=rs.reduce((a,r)=>a+bonusContribution(r),0);return {dep,wdr,bonus,pl:dep-wdr}}

export function clientKey(name:string){return name.normalize('NFKC').trim().toLowerCase()}
export function summarize<T extends Transaction & {client:string}>(rows:T[]){
 const agencies=new Map<string,{name:string,rows:T[],dep:number,wdr:number,bonus:number,pl:number}>();
 const people=new Map<string,{name:string,agency:string,dep:number,wdr:number,bonus:number,pl:number}>();
 for(const r of rows){if(!counted(r))continue;let a=agencies.get(r.agency);if(!a){a={name:r.agency,rows:[],dep:0,wdr:0,bonus:0,pl:0};agencies.set(r.agency,a)}a.rows.push(r);const key=JSON.stringify([r.agency,clientKey(r.client)]);let c=people.get(key);if(!c){c={name:r.client.trim(),agency:r.agency,dep:0,wdr:0,bonus:0,pl:0};people.set(key,c)}for(const group of [a,c]){if(r.type==='DEP')group.dep+=r.amount;else if(r.type==='WDR')group.wdr+=r.amount;group.bonus+=bonusContribution(r);group.pl=group.dep-group.wdr}}
 return {groups:[...agencies.values()].sort((a,b)=>b.dep-a.dep),clients:[...people.values()].sort((a,b)=>a.pl-b.pl||b.wdr-a.wdr||a.name.localeCompare(b.name))}
}

export function clientIdentity(agency:string,client:string){return JSON.stringify([agency,clientKey(client)])}
export function activeClientRows<T extends Transaction & {client:string}>(rows:T[],transferred:Set<string>){return rows.filter(r=>!transferred.has(clientIdentity(r.agency,r.client)))}

export function dailyActivity<T extends Transaction & {client:string,date:string}>(rows:T[],dateKey:(row:T)=>string=(row)=>row.date){
 const make=()=>({dep:0,wdr:0,depClients:new Set<string>(),wdrClients:new Set<string>(),clients:new Set<string>()});const total=make();const days=new Map<string,ReturnType<typeof make>>();
 for(const row of rows){if(!counted(row)||row.amount===0||!['DEP','WDR'].includes(row.type))continue;const date=dateKey(row);if(!date)continue;let day=days.get(date);if(!day){day=make();days.set(date,day)}const known=!!clientKey(row.client)&&clientKey(row.client)!=='unassigned';const key=clientIdentity(row.agency,row.client);for(const group of [day,total]){if(row.type==='DEP'){group.dep++;if(known)group.depClients.add(key)}else{group.wdr++;if(known)group.wdrClients.add(key)}if(known)group.clients.add(key)}}
 const counts=(group:ReturnType<typeof make>)=>({dep:group.dep,wdr:group.wdr,depClients:group.depClients.size,wdrClients:group.wdrClients.size,clients:group.clients.size});return {total:counts(total),days:[...days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,group])=>({date,...counts(group)}))}
}

export function utrKey(value:string){return value.normalize('NFKC').trim().replace(/^[':]+/,'').replace(/\s/g,'').toUpperCase()}
function isUtrKey(key:string){return /^[A-Z0-9]+$/.test(key)&&(key.match(/\d/g)||[]).length>=6&&!/^(?:FREECHIPS?|BONUS|PENDING|HOLD|REFUND|CANCELLED|FAILED)/.test(key)}
export function findUtrEntries<T extends {utr:string}>(rows:T[],query:string){const key=utrKey(query);return isUtrKey(key)?rows.filter(row=>utrKey(row.utr)===key):[]}

export function duplicateUtrs<T extends Transaction & {utr:string,client:string}>(rows:T[]){
 const groups=new Map<string,T[]>();
 for(const row of rows){const agency=row.agency.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');if(agency==='suspensemaster')continue;const key=utrKey(row.utr);if(!isUtrKey(key))continue;const bucket=groups.get(key);if(bucket)bucket.push(row);else groups.set(key,[row])}
 const agencyKey=(name:string)=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
 const knownClient=(name:string)=>!['','unassigned','na','n/a','-'].includes(clientKey(name));
 return [...groups.entries()].filter(([,rs])=>{if(rs.length<2)return false;if(rs.length!==2)return true;const [a,b]=rs;const opposite=a.type==='DEP'&&b.type==='WDR'||a.type==='WDR'&&b.type==='DEP';const matchedRefund=opposite&&hasAgency(a)&&hasAgency(b)&&!isExcludedAgency(a)&&!isExcludedAgency(b)&&knownClient(a.client)&&knownClient(b.client)&&agencyKey(a.agency)===agencyKey(b.agency)&&clientKey(a.client)===clientKey(b.client);return !matchedRefund})
}

export function agencyPercentage(deposit:number,withdrawal:number){if(deposit===0)return null;const pl=deposit-withdrawal;return pl/deposit*100}
export function monthRange(month:string){const match=/^(\d{4})-(\d{2})$/.exec(month);if(!match||Number(match[2])<1||Number(match[2])>12)return {from:'',to:''};const last=new Date(Date.UTC(Number(match[1]),Number(match[2]),0)).getUTCDate();return {from:month+'-01',to:month+'-'+String(last).padStart(2,'0')}}



// Calendar dates and displayed timestamps always follow the business timezone.
export function indiaDate(offset=0,now:number|Date=Date.now()){
 const d=new Date(Number(now)+330*60000);d.setUTCDate(d.getUTCDate()+offset);
 return d.toISOString().slice(0,10);
}
export function indiaDateTime(value:string|number|Date){
 const date=new Date(value);return Number.isFinite(+date)?date.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:true})+' IST':'—';
}


const fdbSubAgencies:Readonly<Record<string,readonly string[]>>=Object.freeze({
 'FDB 05':['FDB 15','FDB 13 FUN'],
 'FDB 08':['FDB 10','FDB 13 VIP']
});
export function subAgencyNames(name:string){return Object.hasOwn(fdbSubAgencies,name)?fdbSubAgencies[name]:[]}
export function parentAgency(name:string){
 const key=name.trim().toUpperCase().replace(/\s+/g,' ');
 for(const [parent,children] of Object.entries(fdbSubAgencies))if(key===parent||children.includes(key))return parent;
 return name;
}
export function rollupAgencies<T extends {name:string}>(groups:T[],merge:(parent:T,child:T)=>T){
 const parents=new Map<string,T & {children:T[]}>();
 for(const group of groups){
  const name=parentAgency(group.name),previous=parents.get(name);
  const children=previous?.children||[];
  if(group.name!==name)children.push(group);
  parents.set(name,{...(previous?merge(previous,group):group),name,children});
 }
 return [...parents.values()];
}
