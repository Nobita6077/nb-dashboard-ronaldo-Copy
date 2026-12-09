import {pull,savedSheetIds} from '../lib/sheets.ts';

interface SyncEnv { DB:D1Database }
type Source = {id:string;data:string;updated:string|null;seq:number};

async function refresh(db:D1Database,source:Source){
  let known:Record<string,string>={};
  try{known=savedSheetIds(JSON.parse(source.data||'[]'))}catch{}
  let next:string;
  try{
    next=JSON.stringify(await pull(source.id,known));
    // A transient empty export must not erase an existing snapshot.
    if(next==='[]'&&source.data!=='[]')throw Error('Google Sheets returned no transactions; last saved data retained.');
  }catch(error){
    const message=error instanceof Error?error.message:'Background sync failed';
    console.error('NB background sheet sync failed',source.seq,message);
    await db.prepare('UPDATE sources SET error = ? WHERE id = ? AND updated IS ?').bind(message.slice(0,500),source.id,source.updated).run();
    return;
  }
  // Do not overwrite a newer refresh saved while Google was responding.
  if(next!==source.data){
    await db.prepare('UPDATE sources SET data = ?, updated = ?, error = NULL WHERE id = ? AND updated IS ?')
      .bind(next,new Date().toISOString(),source.id,source.updated).run();
  }else{
    await db.prepare('UPDATE sources SET error = NULL WHERE id = ? AND updated IS ? AND error IS NOT NULL')
      .bind(source.id,source.updated).run();
  }
}

export async function syncSheetsInBackground(env:SyncEnv,scheduledTime=Date.now()):Promise<void>{
  const db=env.DB;
  await syncLiveSheet(env);
  const current=await db.prepare('SELECT rowid AS seq FROM sources ORDER BY rowid DESC LIMIT 1').first<{seq:number}>();
  if(!current)return;
  const minute=Math.floor(scheduledTime/60000);
  if(minute%10!==0)return;
  const total=await db.prepare('SELECT COUNT(*) AS count FROM sources WHERE rowid < ?').bind(current.seq).first<{count:number}>();
  if(!total?.count)return;
  const slot=Math.floor(minute/10)%total.count;
  const older=await db.prepare('SELECT rowid AS seq,id,data,updated FROM sources WHERE rowid < ? ORDER BY rowid DESC LIMIT 1 OFFSET ?').bind(current.seq,slot).first<Source>();
  if(older)await refresh(db,older);
}

export async function syncLiveSheet({DB:db}:SyncEnv):Promise<void>{
  const token=crypto.randomUUID();
  const now=Date.now();
  // One shared attempt across viewers, regions and the scheduled worker.
  const lease=await db.prepare('INSERT INTO live_sheet_sync(slot,token,next_at) VALUES(1,?,?) ON CONFLICT(slot) DO UPDATE SET token=excluded.token,next_at=excluded.next_at WHERE live_sheet_sync.next_at <= ? RETURNING token')
    .bind(token,now+240000,now).first<{token:string}>();
  if(!lease)return;
  try{
    // The latest added daily sheet stays first even when an old sheet is edited.
    // Read only the snapshot we actually intend to refresh.
    const current=await db.prepare('SELECT rowid AS seq,id,data,updated FROM sources ORDER BY rowid DESC LIMIT 1').first<Source>();
    if(!current)return;
    await refresh(db,current);
  }finally{
    await db.prepare('UPDATE live_sheet_sync SET next_at = ? WHERE slot = 1 AND token = ?').bind(Date.now()+5000,token).run();
  }
}
