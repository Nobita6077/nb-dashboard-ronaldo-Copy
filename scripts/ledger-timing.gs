/** NB Ledger timing v2. Replace the supplied ledgerEdit/setupLedgerTriggers code.
 * Keep unrelated Apps Script functions. Owner runs setupLedgerTriggers once per spreadsheet.
 * J:L are display fields only. Protected NB_WDR_RECORDS and NB_WDR_EVENTS hold history.
 * Manual edits trigger capture. Formula/API/script writes do NOT fire onEdit.
 * Times are trigger observation times, not a Google-provided exact edit timestamp.
 */
const NB_TIMING_VERSION = '2026-10-29-lock-fix-6';
const NB_RECORDS = 'NB_WDR_RECORDS';
const NB_EVENTS = 'NB_WDR_EVENTS';
const NB_ID = '_NB_WDR_ID';
const NB_HEADERS = ['Record ID','Sheet ID','Source date','Agency','Client','Amount','Amount recorded at','UTR recorded at','UTR','Status','Last observed at','Source row','Timing source'];
function validLedgerUtr_(value) {
  const text = String(value == null ? '' : value).trim().replace(/^'/, '');
  return /^[a-z0-9]+$/i.test(text) && (text.match(/\d/g) || []).length >= 6;
}
function validLedgerDate_(value) { return value instanceof Date && !isNaN(value.getTime()); }
function ledgerHeader_(sheet) {
  const rows=sheet.getRange(1,1,Math.min(10,sheet.getMaxRows()),8).getDisplayValues();
  for(let i=0;i<rows.length;i++) if(/^(amount|amt)$/i.test(rows[i][3].trim()) && /date/i.test(rows[i][1])) return i+1;
  throw new Error('WDR Date / Amount header not found. No data changed.');
}
function ledgerIdColumn_(sheet,header) {
  const headers=sheet.getRange(header,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const found=headers.indexOf(NB_ID);if(found>=0)return found+1;
  throw new Error('Run setupLedgerTriggers as owner first.');
}
function ledgerProtect_(range,description) {
  const sheet=range.getSheet();let protection=sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).find(p=>p.getDescription()===description);
  if(!protection) protection=range.protect().setDescription(description);else protection.setRange(range);
  protection.setWarningOnly(false);const owner=Session.getEffectiveUser();protection.addEditor(owner);
  const email=owner.getEmail();const others=protection.getEditors().filter(u=>u.getEmail()!==email);if(others.length)protection.removeEditors(others);
  if(protection.canDomainEdit())protection.setDomainEdit(false);
}
function ledgerStore_(ss,name,headers) {
  let sheet=ss.getSheetByName(name);
  if(!sheet){sheet=ss.insertSheet(name);sheet.getRange(1,1,1,headers.length).setValues([headers]);sheet.setFrozenRows(1)}
  if(sheet.getRange(1,1).getDisplayValue()!==headers[0])throw new Error(name+' already exists with another format. Rename it before setup.');
  let protection=sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).find(p=>p.getDescription()==='NB protected '+name);if(!protection)protection=sheet.protect().setDescription('NB protected '+name);protection.setWarningOnly(false);const owner=Session.getEffectiveUser();protection.addEditor(owner);const others=protection.getEditors().filter(u=>u.getEmail()!==owner.getEmail());if(others.length)protection.removeEditors(others);if(protection.canDomainEdit())protection.setDomainEdit(false);
  if(name===NB_RECORDS){[7,8,11].forEach(col=>sheet.getRange(2,col,Math.max(1,sheet.getMaxRows()-1),1).setNumberFormat('@'));sheet.getRange(2,3,Math.max(1,sheet.getMaxRows()-1),1).setNumberFormat('yyyy-mm-dd');}else if(name===NB_EVENTS){[2,10,11,14].forEach(col=>sheet.getRange(2,col,Math.max(1,sheet.getMaxRows()-1),1).setNumberFormat('@'));}
  return sheet;
}
function ledgerFindRecord_(store,id) {
  if(!id||store.getLastRow()<2)return null;
  const cell=store.getRange(2,1,store.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findNext();
  return cell?{row:cell.getRow(),values:store.getRange(cell.getRow(),1,1,NB_HEADERS.length).getValues()[0]}:null;
}
function ledgerSafeText_(value){const s=String(value==null?'':value);return /^[=+@-]/.test(s)?"'"+s:s;}
function ledgerAmount_(value){
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value!=='string')return null;
  const text=value.trim().replace(/^'/,'').replace(/[₹,\s]/g,'');
  return /^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)&&Number.isFinite(Number(text))?Number(text):null;
}
function ledgerEnsureRows_(sheet,last){if(last>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),Math.max(100,last-sheet.getMaxRows()));}
function ledgerStatus_(kind,message){try{PropertiesService.getDocumentProperties().setProperty('NB_TIMING_'+kind,JSON.stringify({version:NB_TIMING_VERSION,at:new Date().toISOString(),message:String(message)}));}catch(error){console.error(error)}}
function showLedgerTimingStatus(){const p=PropertiesService.getDocumentProperties();const triggers=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());SpreadsheetApp.getUi().alert('NB Timing '+NB_TIMING_VERSION+'\nTriggers: '+triggers.join(', ')+'\nLast success: '+(p.getProperty('NB_TIMING_SUCCESS')||'None')+'\nLast failure: '+(p.getProperty('NB_TIMING_ERROR')||'None'));}
function ledgerStoredDate_(value){if(validLedgerDate_(value))return value;if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)){const date=new Date(value);if(validLedgerDate_(date))return date;}return '';}
function ledgerSerializeRecord_(values){return values.map((value,i)=>[6,7,10].includes(i)&&validLedgerDate_(value)?value.toISOString():value);}
function ledgerSerializeEvent_(values){return values.map((value,i)=>[1,9,10,13].includes(i)&&validLedgerDate_(value)?value.toISOString():value);}
// Owner runs this to expose existing real timestamps without replacing them with NOW.
function repairLedgerTimestampExport(){
 const ss=SpreadsheetApp.getActiveSpreadsheet(),records=ss.getSheetByName(NB_RECORDS);if(!records)throw new Error('NB_WDR_RECORDS not found');const owner=ss.getOwner();if(owner&&owner.getEmail()!==Session.getEffectiveUser().getEmail())throw new Error('Run as spreadsheet owner');const lock=LockService.getDocumentLock();lock.waitLock(20000);
 try{const count=records.getLastRow()-1;if(count<=0)return;const data=records.getRange(2,1,count,NB_HEADERS.length).getValues();[6,7,10].forEach(index=>{const values=data.map(row=>{const date=ledgerStoredDate_(row[index]);return [date?date.toISOString():row[index]]});records.getRange(2,index+1,count,1).setNumberFormat('@').setValues(values)});const sheet=ss.getSheetByName('WDR');if(sheet){const header=ledgerHeader_(sheet),idCol=ledgerIdColumn_(sheet,header),index=new Map(data.map(r=>[String(r[0]),r])),last=sheet.getLastRow();if(last>header){const rows=sheet.getRange(header+1,1,last-header,Math.max(idCol,12)).getValues(),display=rows.map((r,i)=>{const saved=index.get(String(r[idCol-1]||''));if(!saved)return r.slice(9,12);const start=ledgerStoredDate_(saved[6]),end=ledgerStoredDate_(saved[7]);if(!start&&!end)return r.slice(9,12);return [start,end,start?(end?Math.max(0,Math.round((end-start)/60000)):`=MAX(0,ROUND((NOW()-J${header+1+i})*1440,0))`):'']});sheet.getRange(header+1,10,last-header,3).setValues(display);sheet.getRange(header+1,10,last-header,2).setNumberFormat('HH:mm:ss')}}SpreadsheetApp.flush();ss.toast('Saved timestamps exported as ISO time. No missing start time was invented.','Timing export repaired',15);}finally{lock.releaseLock();}
}
function ledgerTransition_(previous,input,at,amountEdited,utrEdited,seed) {
  const old=previous?previous.slice():[input.id,input.sheetId,input.date,input.agency,input.client,input.amount,'','',input.utr,'',at,input.row,'Unknown before installation'];
  [6,7].forEach(i=>old[i]=ledgerStoredDate_(old[i]));const next=old.slice();next[2]=input.date;next[3]=input.agency;next[4]=input.client;next[5]=ledgerAmount_(input.amount)!==null?ledgerAmount_(input.amount):typeof old[5]==='number'&&Number.isFinite(old[5])?old[5]:0;next[8]=input.utr;next[10]=at;next[11]=input.row;
  const amount=ledgerAmount_(input.amount);const validAmount=amount!==null&&amount>0;
  if(!seed&&amountEdited&&validAmount&&!validLedgerDate_(next[6])){next[6]=at;next[12]='Recorded by edit trigger';}
  if(!seed&&utrEdited&&validLedgerUtr_(input.utr)&&!validLedgerDate_(next[7]))next[7]=at;
  // First recorded timestamps are immutable, even if D/E/J/K are cleared later.
  next[9]=validAmount?(validLedgerUtr_(input.utr)?'UTR PRESENT':'PENDING'):'AMOUNT CLEARED';
  return next;
}
function ledgerCapture_(ss,sheet,first,last,amountEdited,utrEdited,at,seed,edit) {
  const header=ledgerHeader_(sheet),idCol=ledgerIdColumn_(sheet,header);first=Math.max(header+1,first);last=Math.min(last,sheet.getLastRow());if(last<first)return;
  const records=ss.getSheetByName(NB_RECORDS),events=ss.getSheetByName(NB_EVENTS);if(!records||!events)throw new Error('Run setupLedgerTriggers first.');
  const count=last-first+1,values=sheet.getRange(first,1,count,Math.max(12,idCol)).getValues();
  const ids=[],display=[],audit=[],updates=[];
  // Small edits load only matching records, rather than downloading the entire growing log.
  // Large pastes still use one bulk read to avoid a lookup per row.
  const bulk=count>10,recordLast=records.getLastRow();
  const recordRows=bulk&&recordLast>=2?records.getRange(2,1,recordLast-1,NB_HEADERS.length).getValues():[];
  const recordIndex=new Map(recordRows.map((values,i)=>[String(values[0]),{row:i+2,values}]));let nextRecordRow=recordLast+1;
  const sourceSheetId=String(sheet.getSheetId());
  // Allocate and save stable IDs in one batch before writing history.
  let newIds=false;values.forEach(r=>{if(!r[idCol-1]&&(r[3]||r[4])){r[idCol-1]=Utilities.getUuid();newIds=true;}});if(newIds)sheet.getRange(first,idCol,count,1).setValues(values.map(r=>[r[idCol-1]||'']));
  values.forEach((r,i)=>{
    const row=first+i;let id=String(r[idCol-1]||'');
    if(!id&&!r[3]&&!r[4]){ids.push(['']);display.push(['','','']);return;}
    if(!id){id=Utilities.getUuid();sheet.getRange(row,idCol).setValue(id);}
    const existing=recordIndex.get(id)||(!bulk?ledgerFindRecord_(records,id):null);
    if(existing&&String(existing.values[1])!==sourceSheetId)throw new Error('Record ID belongs to another sheet.');
    const input={id,sheetId:sourceSheetId,date:r[1],agency:ledgerSafeText_(r[7]),client:ledgerSafeText_(r[6]),amount:r[3],utr:ledgerSafeText_(String(r[4]||'')),row};
    if(edit&&edit.range.getNumRows()===1&&edit.range.getNumColumns()===1&&edit.range.getRow()===row){if(edit.range.getColumn()===4)input.amount=edit.value===undefined?'':edit.value;if(edit.range.getColumn()===5)input.utr=ledgerSafeText_(edit.value===undefined?'':edit.value);}
    const next=ledgerTransition_(existing?.values,input,at,amountEdited,utrEdited,seed);
    const target=existing?existing.row:nextRecordRow++;updates.push({row:target,values:next});recordIndex.set(id,{row:target,values:next});
    const kind=seed?'BASELINE_UNKNOWN_TIME':!existing?'CREATED':amountEdited||utrEdited?'D_E_EDIT':'DETAIL_OR_DISPLAY_EDIT';
    audit.push([Utilities.getUuid(),at,kind,...next]);ids.push([id]);
    let elapsed='';if(validLedgerDate_(next[6]))elapsed=validLedgerDate_(next[7])?Math.max(0,Math.round((next[7]-next[6])/60000)):`=MAX(0,ROUND((NOW()-J${row})*1440,0))`;
    display.push([next[6],next[7],elapsed]);
  });
  // Write consecutive record updates in batches to keep large pastes fast.
  updates.sort((a,b)=>a.row-b.row);for(let i=0;i<updates.length;){const start=updates[i].row,block=[updates[i].values];let j=i+1;while(j<updates.length&&updates[j].row===start+block.length){block.push(updates[j].values);j++;}ledgerEnsureRows_(records,start+block.length-1);records.getRange(start,1,block.length,NB_HEADERS.length).setValues(block.map(ledgerSerializeRecord_));i=j;}
  // Append history before publishing display. Deleting a WDR row does not delete this log.
  if(audit.length){const eventRow=events.getLastRow()+1;ledgerEnsureRows_(events,eventRow+audit.length-1);events.getRange(eventRow,1,audit.length,NB_HEADERS.length+3).setValues(audit.map(ledgerSerializeEvent_));}
  if(!seed)sheet.getRange(first,10,count,3).setValues(display);
  // Formatting is installed once by setup, rather than rewritten on every edit.
}
function ledgerEdit(e) {
  const editedAt=new Date();if(!e||!e.range)return;
  const range=e.range,sheet=range.getSheet(),name=sheet.getName();if(!['DEP','WDR'].includes(name))return;
  const touches=c=>range.getColumn()<=c&&range.getLastColumn()>=c;
  const first=Math.max(2,range.getRow()),last=range.getLastRow();
  // Bank, bonus, remarks and unrelated cells do not change protected timing records.
  if(name==='WDR'&&[2,4,5,7,8,10,11,12].some(touches)){
    const lock=LockService.getDocumentLock();let acquired=false;
    try{lock.waitLock(20000);acquired=true;ledgerCapture_(e.source,sheet,first,last,touches(4),touches(5),editedAt,false,e);SpreadsheetApp.flush();}
    catch(error){ledgerStatus_('ERROR',error.stack||error.message||error);e.source.toast('Timing failed: '+error.message+' · Owner: run showLedgerTimingStatus','NB timing error',20);throw error;}
    finally{if(acquired)lock.releaseLock();}
    // Properties writes are outside the critical section.
    ledgerStatus_('SUCCESS',name+' rows '+first+'-'+last);
  }
  if(touches(3)||touches(4)){
    const end=sheet.getLastRow();let total=0;
    if(end>=2)for(const [bank,amount] of sheet.getRange(2,3,end-1,2).getValues())if(!String(bank||'').trim()&&Number(amount)>0)total++;
    sheet.getRange('Z1').setValue('Blank Bank Count: '+total);
  }
  if(touches(7)){
    const entries=e.source.getSheetByName('ENTRYS');
    if(entries&&entries.getLastRow()>=2){
      const suspicious=new Set(entries.getRange(2,13,entries.getLastRow()-1,1).getValues().flat().filter(String).map(v=>String(v).trim()));
      const matches=[];sheet.getRange(first,7,last-first+1,1).getValues().forEach(([user],i)=>{if(user&&suspicious.has(String(user).trim()))matches.push('G'+(first+i));});
      if(matches.length){sheet.getRangeList(matches).setBackground('black').setFontColor('red');e.source.toast('Suspicious username detected. Please verify: '+matches.join(', '),'SUSPICIOUS CLIENT',15);}
    }
  }
}
function ledgerChange(e){
  if(!e||!['REMOVE_ROW','INSERT_ROW','OTHER'].includes(e.changeType))return;
  // Record structural change; retained records remain intact. Never guess a replacement timestamp.
  const events=e.source.getSheetByName(NB_EVENTS);if(!events)return;
  const lock=LockService.getDocumentLock();lock.waitLock(20000);
  try{const values=[Utilities.getUuid(),new Date(),'STRUCTURE_'+e.changeType,...Array(NB_HEADERS.length).fill('')];ledgerEnsureRows_(events,events.getLastRow()+1);events.getRange(events.getLastRow()+1,1,1,values.length).setValues([values]);}finally{lock.releaseLock();}
}
function setupLedgerTriggers(){
  const ss=SpreadsheetApp.getActiveSpreadsheet(),sheet=ss.getSheetByName('WDR');if(!sheet)throw new Error('WDR sheet nahi mili.');
  const owner=ss.getOwner();if(owner&&owner.getEmail()!==Session.getEffectiveUser().getEmail())throw new Error('Only spreadsheet owner should install timing triggers.');
  const lock=LockService.getDocumentLock();lock.waitLock(20000);
  try{
    const header=ledgerHeader_(sheet);ss.setSpreadsheetTimeZone('Asia/Kolkata');ss.setRecalculationInterval(SpreadsheetApp.RecalculationInterval.MINUTE);
    ledgerStore_(ss,NB_RECORDS,NB_HEADERS);ledgerStore_(ss,NB_EVENTS,['Event ID','Observed at','Event',...NB_HEADERS]);
    const headers=sheet.getRange(header,1,1,sheet.getLastColumn()).getDisplayValues()[0];let idCol=headers.indexOf(NB_ID)+1;
    if(!idCol){idCol=Math.max(27,sheet.getLastColumn()+1);if(sheet.getMaxColumns()<idCol)sheet.insertColumnsAfter(sheet.getMaxColumns(),idCol-sheet.getMaxColumns());sheet.getRange(header,idCol).setValue(NB_ID);}
    // Existing J/K are not trusted or converted into claimed event timestamps.
    // Baseline records explicitly have unknown historical timing.
    // Do not re-seed history on setup: no new UUIDs, duplicate baseline records, or invented times.
    sheet.getRange(header+1,10,sheet.getMaxRows()-header,2).setNumberFormat('HH:mm:ss');
    sheet.getRange(header+1,12,sheet.getMaxRows()-header,1).setNumberFormat('0');
    sheet.getRange(header,10).setNote('NB timing '+NB_TIMING_VERSION+' · India time · captured by ledgerEdit');
    ledgerProtect_(sheet.getRange(1,idCol,sheet.getMaxRows(),1),'NB stable record IDs');sheet.hideColumns(idCol);
    ledgerProtect_(sheet.getRange(header+1,10,sheet.getMaxRows()-header,3),'NB recorded timing J L');
    const target=sheet.getRange(header+1,12,sheet.getMaxRows()-header,1),r=header+1;
    const owned=new Set([`=AND(ISNUMBER($L${r}),$L${r}>45)`,`=AND(ISNUMBER($L${r}),$L${r}>=30,$L${r}<=45)`,`=AND(ISNUMBER($L${r}),$L${r}<30)`]);const rules=sheet.getConditionalFormatRules().filter(rule=>{const c=rule.getBooleanCondition();return !(c&&c.getCriteriaType()===SpreadsheetApp.BooleanCriteria.CUSTOM_FORMULA&&owned.has(c.getCriteriaValues()[0])&&rule.getRanges().length===1&&rule.getRanges()[0].getA1Notation()===target.getA1Notation())});
    const formats=[[`=AND(ISNUMBER($L${r}),$L${r}>45)`,'red'],[`=AND(ISNUMBER($L${r}),$L${r}>=30,$L${r}<=45)`,'yellow'],[`=AND(ISNUMBER($L${r}),$L${r}<30)`,'#ccffcc']].map(([formula,colour])=>SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setBackground(colour).setRanges([target]).build());sheet.setConditionalFormatRules([...formats,...rules]);
    // Only replace this timing system's triggers. Unrelated handlers remain installed.
    const handlers=new Set(['onEdit','ledgerEdit','checkMissingWdrTimes','ledgerChange']);ScriptApp.getProjectTriggers().forEach(t=>{if(handlers.has(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);});
    ScriptApp.newTrigger('ledgerEdit').forSpreadsheet(ss).onEdit().create();ScriptApp.newTrigger('ledgerChange').forSpreadsheet(ss).onChange().create();
    ledgerStatus_('SETUP','Owner trigger installation completed');SpreadsheetApp.flush();ss.toast('Protected timing history ready. Old timing is unknown; new edits will be recorded.','NB timing setup',15);
  }finally{lock.releaseLock();}
}
