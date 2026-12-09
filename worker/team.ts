import {recordActivity} from './activity.ts';
export type TeamEnv={DB?:D1Database;ALLOWED_EMAILS:string;OWNER_EMAIL?:string};
export type Role='owner'|'operator'|'viewer';
export type TeamMember={email:string;name:string;role:Role;active:number;updated:string|null};
export function normalizeEmail(value:string){return value.trim().toLowerCase()}
export function legacyEmails(env:TeamEnv){return (env.ALLOWED_EMAILS||'').split(',').map(normalizeEmail).filter(Boolean)}
export function ownerEmail(env:TeamEnv){return normalizeEmail(env.OWNER_EMAIL||legacyEmails(env)[0]||'')}
export async function ensureTeam(env:TeamEnv){if(!env.DB)throw Error('Database binding DB is missing.');await env.DB.prepare("CREATE TABLE IF NOT EXISTS team_members (email TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('operator','viewer')), active INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL)").run()}
export async function memberAccess(email:string,env:TeamEnv):Promise<{role:Role;name:string}|null>{email=normalizeEmail(email);if(!email)return null;if(email===ownerEmail(env))return {role:'owner',name:''};await ensureTeam(env);const member=await env.DB!.prepare('SELECT email,name,role,active,updated FROM team_members WHERE email = ?').bind(email).first<TeamMember>();if(member)return member.active?{role:member.role,name:member.name}:null;if(legacyEmails(env).includes(email))return {role:'operator',name:''};return null}
export async function listTeam(env:TeamEnv){await ensureTeam(env);const result=await env.DB!.prepare('SELECT email,name,role,active,updated FROM team_members ORDER BY name COLLATE NOCASE').all<TeamMember>();const records=new Map((result.results||[]).map(m=>[m.email,m]));for(const email of legacyEmails(env))if(!records.has(email))records.set(email,{email,name:email.split('@')[0],role:'operator',active:1,updated:null});const owner=ownerEmail(env);records.set(owner,{email:owner,name:'Owner',role:'owner',active:1,updated:null});return [...records.values()].sort((a,b)=>(a.role==='owner'?-1:b.role==='owner'?1:a.name.localeCompare(b.name)))}
function invalid(message:string){return Response.json({error:message},{status:400})}
export async function teamRoute(req:Request,env:TeamEnv,user:{role:Role;email?:string;name?:string}){
 if(user.role!=='owner')return Response.json({error:'Only the owner can manage team access.'},{status:403});
 if(req.method==='GET')return Response.json({members:await listTeam(env)});
 if(!['POST','PATCH'].includes(req.method))return new Response('Method not allowed',{status:405});
 if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return new Response('Forbidden',{status:403});
 let body:any;try{body=await req.json()}catch{return invalid('Invalid request.')}
 const email=typeof body.email==='string'?normalizeEmail(body.email):'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return invalid('Enter a valid Google account email.');
 if(email===ownerEmail(env))return invalid('Owner access cannot be changed or disabled.');
 await ensureTeam(env);
 if(req.method==='POST'){
  const name=typeof body.name==='string'?body.name.trim():'';if(name.length<1||name.length>80)return invalid('Member name must be 1–80 characters.');
  if(!['operator','viewer'].includes(body.role))return invalid('Choose Viewer or Operator.');
  await env.DB!.prepare('INSERT INTO team_members (email,name,role,active,updated) VALUES (?,?,?,1,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name, role=excluded.role, active=1, updated=excluded.updated').bind(email,name,body.role,new Date().toISOString()).run();
 }else{
  if(typeof body.active!=='boolean')return invalid('Choose active or disabled.');
  const existing=await env.DB!.prepare('SELECT name,role FROM team_members WHERE email = ?').bind(email).first<{name:string;role:string}>();
  if(!existing&&!legacyEmails(env).includes(email))return invalid('Team member was not found.');
  await env.DB!.prepare('INSERT INTO team_members (email,name,role,active,updated) VALUES (?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET active=excluded.active, updated=excluded.updated').bind(email,existing?.name||email.split('@')[0],existing?.role||'operator',body.active?1:0,new Date().toISOString()).run();
 }
 await recordActivity(env.DB!,user,req.method==='POST'?'Team member saved':body.active?'Team member enabled':'Team member disabled',email+(req.method==='POST'?' / '+body.role:''));
 return Response.json({ok:true,members:await listTeam(env)});
}
