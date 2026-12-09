type DatedRow={date?:string,isoDate?:string};
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function key(row:DatedRow){
 for(const raw of [row.isoDate,row.date]){
  const value=raw?.trim()||'';
  const iso=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy=value.match(/^(\d{1,2})[-/](\d{1,2}|[a-z]{3})[-/](\d{4})$/i);
  const year=Number(iso?.[1]||dmy?.[3]);
  const day=Number(iso?.[3]||dmy?.[1]);
  const month=iso?Number(iso[2]):dmy?(/^\d+$/.test(dmy[2])?Number(dmy[2]):months.indexOf(dmy[2].toLowerCase())+1):0;
  if(year>=1000&&month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate())return year*10000+month*100+day;
 }
 return 0;
}
export function newestFirst(a:DatedRow,b:DatedRow){return key(b)-key(a);}
