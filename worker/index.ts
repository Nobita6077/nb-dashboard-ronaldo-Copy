import {syncSheetsInBackground,syncLiveSheet} from './background-sync.ts';
import {bankFundsRoute} from './bank-funds.ts';
import {passwordsRoute} from './passwords.ts';
import {storageError} from './storage-errors.ts';
import {timingRoute} from './timing.ts';
import {recordActivity,activityRoute} from './activity.ts';
import {clientKey} from '../lib/reporting.ts';
import {teamRoute} from './team.ts';
import {pull,savedSheetIds,rawSheet} from '../lib/sheets.ts';
import {authRoute,currentUser,ready,setupIssues,type AuthEnv} from './auth.ts';
interface Env extends AuthEnv {DB:D1Database;ASSETS:Fetcher}
function json(body:unknown,status=200){return Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
export default {
 async scheduled(_event:ScheduledEvent,env:Env,ctx:ExecutionContext):Promise<void>{
  ctx.waitUntil(syncSheetsInBackground(env,_event.scheduledTime));
 },
 async fetch(req:Request,env:Env,ctx?:ExecutionContext):Promise<Response>{
 const path=new URL(req.url).pathname;
 try{
 if(path.startsWith('/auth/'))return await authRoute(req,env);
 if(path==='/api/me'){if(!ready(env))return json({error:'Cloudflare Production: '+setupIssues(env).join('; ')+'. Settings → Variables and secrets mein listed setting update karke Save and deploy karein.'},503);const user=await currentUser(req,env);return json({user:user?{email:user.email,name:user.name,role:user.role}:null})}
 if(path.startsWith('/api/')){
  const user=await currentUser(req,env);if(!user)return json({error:'Please sign in to NB Dashboard.'},401);
  if(path==='/api/bank-funds'){if(!env.DB)return json({error:'Database binding DB is missing.'},503);return await bankFundsRoute(req,env.DB,user.role);}
  if(path==='/api/passwords')return await passwordsRoute(req,env,user);
  if(path==='/api/timing'){if(!env.DB)return json({error:'Database binding DB is missing.'},503);return await timingRoute(req,env.DB,user.role)}
  if(path==='/api/activity'){if(!env.DB)return json({error:'Database binding DB is missing.'},503);const response=await activityRoute(req,env.DB,user.role);response.headers.set('Cache-Control','no-store');return response;}
  if(path==='/api/team'){const response=await teamRoute(req,env,user);response.headers.set('Cache-Control','no-store');return response;}
  if(path==='/api/client-transfers'){
   if(!env.DB)return json({error:'Database binding DB is missing.'},503);
   if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
   if(req.method==='POST'&&(user.role==='viewer'||req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin))return json({error:'Permission denied'},403);
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS client_transfers (agency TEXT NOT NULL, client TEXT NOT NULL, transferred INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY (agency,client))').run();
   if(req.method==='GET'){const result=await env.DB.prepare('SELECT agency,client FROM client_transfers WHERE transferred = 1 ORDER BY agency,client').all();return json(result.results)}
   let body:any;try{body=await req.json()}catch{return json({error:'Invalid request'},400)}
   if(typeof body?.agency!=='string'||!body.agency.trim()||body.agency.length>256||typeof body.client!=='string'||!body.client.trim()||body.client.length>256||typeof body.transferred!=='boolean')return json({error:'Agency, client and Yes/No transfer status required.'},400);
   await env.DB.prepare('INSERT INTO client_transfers (agency,client,transferred,updated,updated_by) VALUES (?,?,?,?,?) ON CONFLICT(agency,client) DO UPDATE SET transferred=excluded.transferred,updated=excluded.updated,updated_by=excluded.updated_by').bind(body.agency,clientKey(body.client),body.transferred?1:0,new Date().toISOString(),user.email).run();await recordActivity(env.DB,user,body.transferred?'Client transferred':'Client restored',body.agency+' / '+clientKey(body.client));return json({ok:true})
  }
  if(path!=='/api/data')return json({error:'Not found'},404);
  if(!env.DB)return json({error:'Database binding DB is missing.'},503);
  if(req.method==='GET'){
   const query=new URL(req.url).searchParams;
   if(query.has('source')){const id=query.get('source')||'';if(!/^[a-zA-Z0-9_-]+$/.test(id))return json({error:'Invalid sheet ID.'},400);const source=await env.DB.prepare('SELECT data FROM sources WHERE id = ?').bind(id).first<{data:string}>();if(!source)return json({error:'Sheet no longer saved.'},404);return new Response(source.data,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
   if(query.get('metadata')==='1'){ctx?.waitUntil(syncLiveSheet(env).catch(error=>console.error('NB live sync failed',error)));const d=await env.DB.prepare('SELECT id,url,updated,error FROM sources ORDER BY updated DESC, id').all();return json(d.results)}
   const d=await env.DB.prepare('SELECT id,url,data,updated,error FROM sources ORDER BY updated DESC, id').all();return json(d.results)
  }
  if(!['POST','DELETE'].includes(req.method))return json({error:'Method not allowed'},405);
  if(user.role==='viewer')return json({error:'Viewer accounts can view reports. Only the owner or an operator can sync sheets.'},403);
  if(req.headers.get('origin')&&new URL(req.url).origin!==req.headers.get('origin'))return json({error:'Forbidden'},403);
  const action=new URL(req.url).searchParams.get('action');
  if(req.method==='POST'&&action==='save'){
   if(Number(req.headers.get('X-NB-Sheet-Parser')||0)<2)return json({error:'Dashboard update available. Refresh this tab once before syncing; saved data is safe.'},409);
   const id=new URL(req.url).searchParams.get('id')||'';if(!/^[a-zA-Z0-9_-]+$/.test(id))return json({error:'Invalid sheet ID.'},400);
   const data=await req.text();
   const found=await env.DB.prepare('SELECT id FROM sources WHERE id = ?').bind(id).first();if(!found)return json({error:'Sheet no longer saved.'},404);
   const updated=new Date().toISOString();
   const result=await env.DB.prepare("WITH payload AS (SELECT ? AS snapshot) UPDATE sources SET data = (SELECT snapshot FROM payload), updated = ?, error = NULL WHERE id = ? AND (SELECT CASE WHEN json_valid(snapshot) THEN CASE WHEN json_type(snapshot)='array' THEN NOT EXISTS (SELECT 1 FROM json_each(snapshot) WHERE CASE WHEN type!='object' THEN 1 ELSE COALESCE(json_extract(value,'$.type'),'') NOT IN ('DEP','WDR') OR COALESCE(json_type(value,'$.amount'),'') NOT IN ('integer','real') OR COALESCE(json_type(value,'$.agency'),'')!='text' OR COALESCE(json_type(value,'$.client'),'')!='text' OR COALESCE(json_type(value,'$.utr'),'')!='text' OR COALESCE(json_type(value,'$.date'),'')!='text' END) ELSE 0 END ELSE 0 END FROM payload)").bind(data,updated,id).run();
   if(Number(result.meta?.changes??(result as any).changes??0)===0)return json({error:'Invalid snapshot. Previous data retained.'},400);return json({ok:true,updated})
  }
  const b:any=await req.json();let id:string;
  if(req.method==='DELETE'){if(user.role!=='owner')return json({error:'Only the owner can remove saved sheets.'},403);id=String(b.id||'');if(!/^[a-zA-Z0-9_-]+$/.test(id))return json({error:'Invalid sheet ID.'},400);const removed=await env.DB.prepare('DELETE FROM sources WHERE id = ?').bind(id).run();if(Number(removed.meta?.changes??(removed as any).changes??0)>0)await recordActivity(env.DB,user,'Sheet removed',id);return json({ok:true})}
  if(b.url){let u:URL;try{u=new URL(b.url)}catch{return json({error:'Valid Google Sheet link paste karein.'},400)}if(u.hostname!=='docs.google.com'||!/^\/spreadsheets\/d\/[a-zA-Z0-9_-]+/.test(u.pathname))return json({error:'Valid Google Sheet link paste karein.'},400);id=u.pathname.split('/')[3];const added=await env.DB.prepare('INSERT INTO sources (id,url,data) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING').bind(id,`https://docs.google.com/spreadsheets/d/${id}/edit`,'[]').run();if(Number(added.meta?.changes??(added as any).changes??0)>0)await recordActivity(env.DB,user,'Sheet added',id)}
  else{id=String(b.id||'');if(!/^[a-zA-Z0-9_-]+$/.test(id))return json({error:'Invalid sheet ID.'},400);const found=await env.DB.prepare('SELECT id FROM sources WHERE id = ?').bind(id).first();if(!found)return json({error:'Pehle sheet ka link Save & sync karein.'},404)}
  if(action==='fetch'){
   const type=new URL(req.url).searchParams.get('type')||'';if(!['DEP','WDR'].includes(type))return json({error:'Invalid sheet type.'},400);
   try{
    let known:Record<string,string>={};for(const kind of ['DEP','WDR'])if(/^\d+$/.test(String(b.gids?.[kind]??'')))known[kind]=String(b.gids[kind]);
    if(!known.DEP||!known.WDR){const saved=await env.DB.prepare("SELECT (SELECT json_extract(value,'$.gid') FROM json_each(data) WHERE json_extract(value,'$.type')='DEP' AND json_extract(value,'$.gid') IS NOT NULL LIMIT 1) AS dep, (SELECT json_extract(value,'$.gid') FROM json_each(data) WHERE json_extract(value,'$.type')='WDR' AND json_extract(value,'$.gid') IS NOT NULL LIMIT 1) AS wdr FROM sources WHERE id = ?").bind(id).first<{dep:string|null,wdr:string|null}>();
    for(const kind of ['DEP','WDR']){const value=saved?.[kind==='DEP'?'dep':'wdr'];if(/^\d+$/.test(String(value??'')))known[kind]=String(value)}}
    const {response,gids}=await rawSheet(id,type,known);
    return new Response(response.body,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Sheet-Id':id,'X-DEP-Gid':gids.DEP,'X-WDR-Gid':gids.WDR}})
   }catch(e){const error=e instanceof Error?e.message:'Sheet fetch failed';await env.DB.prepare('UPDATE sources SET error = ? WHERE id = ?').bind(error,id).run();return json({error},422)}
  }
  try{const snapshot=await env.DB.prepare('SELECT data FROM sources WHERE id = ?').bind(id).first<{data:string}>();let known:Record<string,string>={};try{known=savedSheetIds(JSON.parse(snapshot?.data||'[]'))}catch{}const rows=await pull(id,known);await env.DB.prepare('UPDATE sources SET data = ?, updated = ?, error = NULL WHERE id = ?').bind(JSON.stringify(rows),new Date().toISOString(),id).run();return json({ok:true,count:rows.length})}
  catch(e){const raw=e instanceof Error?e.message:'Sync failed';const error=/internal error|reference =/i.test(raw)?'Google Sheet se connection nahi hua. Purana data safe hai. Sync all se retry karein.':raw;await env.DB.prepare('UPDATE sources SET error = ? WHERE id = ?').bind(error,id).run();return json({error},422)}
 }
 return env.ASSETS.fetch(req);
 }catch(error){const failure=storageError(error);console.error('NB API failure',path,failure.code,error);return json({error:failure.error,code:failure.code},failure.status)}
}};

