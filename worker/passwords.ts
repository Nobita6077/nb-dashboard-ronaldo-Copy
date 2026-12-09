import {memberAccess,normalizeEmail,type Role} from './team.ts';
import {recordActivity} from './activity.ts';

type Env={DB?:D1Database;SESSION_SECRET:string;ALLOWED_EMAILS:string;OWNER_EMAIL?:string};
type Actor={email:string;name:string;role:Role;sub:string};
type Credential={email:string;salt:string;hash:string;version:string;display_name?:string};
const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(24)).buffer);
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function ensurePasswords(env:Env){if(!env.DB)throw Error('Database binding DB is missing.');await env.DB.prepare("CREATE TABLE IF NOT EXISTS password_credentials (email TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL,version TEXT NOT NULL,display_name TEXT NOT NULL DEFAULT '',updated TEXT NOT NULL)").run();}
export async function getCredential(env:Env,email:string){await ensurePasswords(env);return env.DB!.prepare('SELECT email,salt,hash,version,display_name FROM password_credentials WHERE email = ?').bind(email).first<Credential>();}
async function keyedHash(value:string,secret:string){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));}
export async function passwordHash(password:string,salt:string,secret:string){
 // Use native Web Crypto within Workers' per-call PBKDF2 iteration limit. The
 // final HMAC keeps the server pepper out of D1 and separates it from session signing.
 const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-512'},material,512);
 return keyedHash('nb-dashboard-password-v1:'+hex(bits),secret);
}
export async function passwordMatches(password:string,credential:Credential,secret:string){const actual=await passwordHash(password,credential.salt,secret);let diff=actual.length^credential.hash.length;for(let i=0;i<actual.length;i++)diff|=actual.charCodeAt(i)^(credential.hash.charCodeAt(i)||0);return diff===0;}
async function attemptAllowed(env:Env,scope:string,value:string,limit:number){
 await env.DB!.prepare('CREATE TABLE IF NOT EXISTS password_attempts (key TEXT PRIMARY KEY,window INTEGER NOT NULL,attempts INTEGER NOT NULL)').run();
 const id=scope+':'+await keyedHash('nb-login-limit:'+value,env.SESSION_SECRET),window=Math.floor(Date.now()/900000);
 await env.DB!.prepare('INSERT INTO password_attempts (key,window,attempts) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN password_attempts.window=excluded.window THEN password_attempts.attempts+1 ELSE 1 END,window=excluded.window').bind(id,window).run();
 const row=await env.DB!.prepare('SELECT attempts FROM password_attempts WHERE key = ?').bind(id).first<{attempts:number}>();return !!row&&row.attempts<=limit;
}
export async function readPasswordBody(req:Request):Promise<Record<string,unknown>|null>{if(Number(req.headers.get('Content-Length')||0)>4096)return null;try{const text=await req.text();if(text.length>4096)return null;const body=JSON.parse(text);return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
export function sameOrigin(req:Request){return !req.headers.get('origin')||req.headers.get('origin')===new URL(req.url).origin;}
export async function passwordLogin(req:Request,env:Env):Promise<{email:string;name:string;version:string}|Response>{
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!sameOrigin(req))return json({error:'Permission denied'},403);
 const body=await readPasswordBody(req);if(!body)return json({error:'Enter your email and dashboard password.'},400);
 const email=typeof body.email==='string'?normalizeEmail(body.email):'',password=typeof body.password==='string'?body.password:'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||password.length<1||password.length>128)return json({error:'Email or dashboard password is incorrect.'},401);
 if(!env.DB)return json({error:'Login is temporarily unavailable.'},503);
 // CF-Connecting-IP is set by Cloudflare, never by a body field.
 if(!await attemptAllowed(env,'ip',req.headers.get('CF-Connecting-IP')||'unknown',40)||!await attemptAllowed(env,'email',email,10))return new Response(JSON.stringify({error:'Too many login attempts. Try again in 15 minutes or use Google.'}),{status:429,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':'900'}});
 const credential=await getCredential(env,email),access=await memberAccess(email,env);
 // Run the same hash for unknown accounts; do not disclose account/password status.
 const valid=await passwordMatches(password,credential||{email,salt:'nb-dummy-salt-for-unconfigured-account',hash:'0'.repeat(64),version:''},env.SESSION_SECRET);
 if(!credential||!access||!valid)return json({error:'Email or dashboard password is incorrect.'},401);
 return {email,name:access.name||credential.display_name||email.split('@')[0],version:credential.version};
}
export async function passwordsRoute(req:Request,env:Env,user:Actor){
 if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
 if(req.method==='GET'){await ensurePasswords(env);const credential=await getCredential(env,user.email);return json({configured:!!credential,requiresCurrent:!!credential&&user.sub.startsWith('password:')});}
 if(!sameOrigin(req))return json({error:'Permission denied'},403);
 const body=await readPasswordBody(req);if(!body)return json({error:'Invalid request.'},400);
 const email=typeof body.email==='string'?normalizeEmail(body.email):user.email;
 if(email!==user.email&&user.role!=='owner')return json({error:'Only the owner can set another member’s password.'},403);
 if(!await memberAccess(email,env))return json({error:'Add or enable this team member first.'},400);
 const password=typeof body.password==='string'?body.password:'';
 if(password.length<6||password.length>128||!password.trim())return json({error:'Use a dashboard password with 6–128 characters.'},400);
 const previous=await getCredential(env,email);
 // Password sessions need the old password for self-service changes. A verified
 // Google session remains the recovery path; members cannot reset anyone else.
 if(email===user.email&&previous&&user.sub.startsWith('password:')){
  if(typeof body.currentPassword!=='string'||body.currentPassword.length>128||!await passwordMatches(body.currentPassword,previous,env.SESSION_SECRET))return json({error:'Current dashboard password is incorrect.'},403);
 }
 const salt=random(),version=random(),hash=await passwordHash(password,salt,env.SESSION_SECRET);
 await env.DB!.prepare('INSERT INTO password_credentials (email,salt,hash,version,display_name,updated) VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET salt=excluded.salt,hash=excluded.hash,version=excluded.version,display_name=excluded.display_name,updated=excluded.updated').bind(email,salt,hash,version,email===user.email?user.name:previous?.display_name||'',new Date().toISOString()).run();
 await recordActivity(env.DB!,user,'Dashboard password '+(previous?'reset':'set'),email);
 return json({ok:true,signInAgain:email===user.email&&user.sub.startsWith('password:')});
}
