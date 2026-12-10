import {csv} from './sheets.ts';
export type BankFund={id:string;amount:number;date:string;gid:string;updated:string};
export function parseBankFund(input:string){
 if(/^\s*(?:<!doctype|<html)/i.test(input))throw Error('SUMMARY J1 could not be read.');
 const value=csv(input)[0]?.[0]?.trim().replace(/^'/,'')||'';
 const normalized=value.replace(/[₹,\s]/g,'');
 const amount=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)?Number(normalized):NaN;
 if(!Number.isFinite(amount)||Math.abs(amount)>1e15)throw Error('SUMMARY J1 must contain a numeric Bank Fund amount.');
 return amount;
}
export function bankFundForPeriod(records:BankFund[],from:string,to:string){if(!from||!to||from>to)return null;return records.filter(r=>r.date>=from&&r.date<=to).sort((a,b)=>b.date.localeCompare(a.date)||b.updated.localeCompare(a.updated)||a.id.localeCompare(b.id))[0]||null;}
export function bankFundSourceDate(data:string){try{const dates=(JSON.parse(data) as {date?:string}[]).map(r=>{const value=String(r.date||'');if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const match=value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);if(match)return `${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`;const d=new Date(value);return isNaN(+d)?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}).filter(Boolean);return dates.sort().at(-1)||'';}catch{return '';}}
