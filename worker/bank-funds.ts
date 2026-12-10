import {sheetIds} from '../lib/sheets.ts';
import type {Role} from './team.ts';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function ensure(db:D1Database){await db.prepare('CREATE TABLE IF NOT EXISTS bank_funds (id TEXT PRIMARY KEY,amount REAL NOT NULL,date TEXT NOT NULL,gid TEXT NOT NULL,updated TEXT NOT NULL)').run();}
async function summaryGid(id:string){if(id==='1Ykuq0yT8yfTVb5tRca_0GvH_msdnSVffC032eqYcX-0')return '1332792464';for(const page of ['htmlview','htmlview?widget=true&headers=false']){const response=await fetch(`https://docs.google.com/spreadsheets/d/${id}/${page}`,{signal:AbortSignal.timeout(20000),cache:'no-store'});if(!response.ok){await response.body?.cancel();continue;}const tabs=sheetIds(await response.text());const gid=tabs.SUMMARY||tabs.SUMMER;if(gid&&/^\d+$/.test(gid))return gid;}throw Error('SUMMARY / Summer tab was not found.');}
export async function bankFundsRoute(req:Request,db:D1Database,role:Role){
 if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
 if(req.method==='POST'&&(role==='viewer'||req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin))return json({error:'Permission denied'},403);
 await ensure(db);
 if(req.method==='GET'){const result=await db.prepare('SELECT bank_funds.id,amount,date,gid,bank_funds.updated FROM bank_funds INNER JOIN sources ON sources.id=bank_funds.id ORDER BY date DESC,bank_funds.updated DESC').all();return json(result.results);}
 let body:any;try{body=await req.json();}catch{return json({error:'Invalid request'},400);}
 const id=typeof body?.id==='string'?body.id:'';if(!/^[a-zA-Z0-9_-]+$/.test(id))return json({error:'Invalid sheet ID'},400);
 if(!await db.prepare('SELECT id FROM sources WHERE id = ?').bind(id).first())return json({error:'Add this daily sheet first.'},404);
 const action=new URL(req.url).searchParams.get('action');
 if(action==='fetch'){
  try{const saved=await db.prepare('SELECT gid FROM bank_funds WHERE id = ?').bind(id).first<{gid:string}>();const known=saved?.gid;const gid=known&&/^\d+$/.test(known)?known:await summaryGid(id);
   const response=await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}&range=J1:J1`,{signal:AbortSignal.timeout(20000),cache:'no-store'});
   if(!response.ok){await response.body?.cancel();throw Error('Bank Fund sheet access failed ('+response.status+').');}
   return new Response(response.body,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','X-Summary-Gid':gid}});
  }catch(error){return json({error:error instanceof Error?error.message:'Bank Fund fetch failed. Last saved balance retained.'},422);}
 }
 if(action!=='save')return json({error:'Unknown action'},400);
 if(typeof body.amount!=='number'||!Number.isFinite(body.amount)||Math.abs(body.amount)>1e15||typeof body.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.date)||typeof body.gid!=='string'||!/^\d+$/.test(body.gid))return json({error:'Invalid Bank Fund balance'},400);
 await db.prepare('INSERT INTO bank_funds (id,amount,date,gid,updated) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET amount=excluded.amount,date=excluded.date,gid=excluded.gid,updated=excluded.updated WHERE bank_funds.amount IS NOT excluded.amount OR bank_funds.date IS NOT excluded.date OR bank_funds.gid IS NOT excluded.gid').bind(id,body.amount,body.date,body.gid,new Date().toISOString()).run();
 return json({ok:true});
}
