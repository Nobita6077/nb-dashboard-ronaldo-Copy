import {newestFirst} from './report-date.ts';
import {agencyBonuses} from './bonus.ts';
import {counted,parentAgency,subAgencyNames} from './reporting.ts';
import type {BonusAgency} from './bonus';
// Small uncompressed OOXML workbook: no runtime dependency or network request.
const xml=(s:string)=>s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function zip(files:Record<string,string>){const encoder=new TextEncoder(),parts:Uint8Array[]=[],directory:Uint8Array[]=[];let offset=0;const header=(size:number)=>new Uint8Array(size);const crc=(data:Uint8Array)=>{let n=0xffffffff;for(const b of data){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0};for(const [name,text] of Object.entries(files)){const filename=encoder.encode(name),data=encoder.encode(text),checksum=crc(data),local=header(30),l=new DataView(local.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint32(14,checksum,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,filename.length,true);parts.push(local,filename,data);const central=header(46),c=new DataView(central.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint32(16,checksum,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,filename.length,true);c.setUint32(42,offset,true);directory.push(central,filename);offset+=30+filename.length+data.length}const end=header(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,Object.keys(files).length,true);e.setUint16(10,Object.keys(files).length,true);e.setUint32(12,directory.reduce((n,p)=>n+p.length,0),true);e.setUint32(16,offset,true);const all=[...parts,...directory,end],result=new Uint8Array(all.reduce((n,p)=>n+p.length,0));let at=0;for(const p of all){result.set(p,at);at+=p.length}return result}
export function bonusWorkbook(agencies:BonusAgency[],from:string,to:string){
const text=(ref:string,value:string,style=0)=>`<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
const number=(ref:string,value:number,formula?:string)=>`<c r="${ref}" s="2">${formula?`<f>${formula}</f>`:''}<v>${Number.isFinite(value)?value:0}</v></c>`;
const rows=[`<row r="1">${text('A1','NB Dashboard · Bonus Report',1)}</row>`,`<row r="2">${text('A2',`${from} to ${to}`)}</row>`,`<row r="4">${['Agency','Deposit Bonus','WDR Reverse Bonus','Net Bonus (100%)','70% Share','30% Share'].map((v,i)=>text('ABCDEF'[i]+'4',v,1)).join('')}</row>`];agencies.forEach((a,i)=>{const r=i+5;rows.push(`<row r="${r}">${text('A'+r,a.name)}${number('B'+r,a.deposit)}${number('C'+r,a.withdrawal)}${number('D'+r,a.net,`B${r}-C${r}`)}</row>`)});const end=agencies.length+5,total=agencies.reduce((t,a)=>({deposit:t.deposit+a.deposit,withdrawal:t.withdrawal+a.withdrawal,net:t.net+a.net}),{deposit:0,withdrawal:0,net:0});rows.push(`<row r="${end}">${text('A'+end,'Total',1)}${number('B'+end,total.deposit,agencies.length?`SUM(B5:B${end-1})`:'0')}${number('C'+end,total.withdrawal,agencies.length?`SUM(C5:C${end-1})`:'0')}${number('D'+end,total.net,`B${end}-C${end}`)}</row>`);
return zip({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
'_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Bonus Report" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>',
'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
'xl/styles.xml':'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf fontId="0"/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
'xl/worksheets/sheet1.xml':`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="42" customWidth="1"/><col min="2" max="4" width="24" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A4:D${end-1}"/></worksheet>`});}

export function reportWorkbook(title:string,headings:string[],records:(string|number)[][],period:string){const text=(ref:string,value:string,style=0)=>`<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;const col=(index:number)=>{let out='';for(let n=index+1;n;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out};const rows=[`<row r="1">${text('A1',title,1)}</row>`,`<row r="2">${text('A2',period)}</row>`,`<row r="4">${headings.map((h,i)=>text(col(i)+'4',h,1)).join('')}</row>`,...records.map((row,index)=>`<row r="${index+5}">${row.map((value,i)=>typeof value==='number'?`<c r="${col(i)}${index+5}" s="2"><v>${Number.isFinite(value)?value:0}</v></c>`:text(col(i)+(index+5),value)).join('')}</row>`)];const base=bonusWorkbook([],'','');const files:Record<string,string>={};const view=new DataView(base.buffer);let offset=0;while(view.getUint32(offset,true)===0x04034b50){const size=view.getUint32(offset+18,true),length=view.getUint16(offset+26,true),start=offset+30+length;files[new TextDecoder().decode(base.slice(offset+30,start))]=new TextDecoder().decode(base.slice(start,start+size));offset=start+size}files['xl/workbook.xml']=files['xl/workbook.xml'].replace('name="Bonus Report"',`name="${xml(title.replace(/[\\/?*\[\]:]/g,' ').slice(0,31))}"`);files['xl/worksheets/sheet1.xml']=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="${headings.length}" width="23" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A4:${col(headings.length-1)}${records.length+4}"/></worksheet>`;return zip(files)}

export type BonusExportRow={type:string;date:string;isoDate?:string;agency:string;client:string;amount:number;bonus:number;revBonus?:number;utr:string;bank?:string;remarks?:string;source?:string;gid?:string;row:number};

// Full, unpaginated bonus export. Summary is tied to the same detail cells
// included in Deposit/WDR, so clients can trace every agency total.
export function detailedBonusWorkbook(filteredRows:BonusExportRow[],from:string,to:string){
 const safeNumber=(n:number)=>Number.isFinite(n)?n:0;
 const bonus=(r:BonusExportRow)=>safeNumber(r.type==='DEP'?r.bonus||0:Math.abs(r.revBonus??r.bonus??0));
 const records=filteredRows.filter(counted).filter(r=>(r.type==='DEP'||r.type==='WDR')&&bonus(r)!==0).sort((a,b)=>newestFirst(a,b)||a.agency.localeCompare(b.agency)||a.client.localeCompare(b.client)||(a.source||'').localeCompare(b.source||'')||a.row-b.row);
 const dep=records.filter(r=>r.type==='DEP'),wdr=records.filter(r=>r.type==='WDR'),agencies=agencyBonuses(records.map(r=>({...r,agency:parentAgency(r.agency)})));
 const text=(ref:string,value:string,style=0)=>`<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
 const number=(ref:string,value:number,formula?:string,style=2)=>`<c r="${ref}" s="${style}">${formula?`<f>${xml(formula)}</f>`:''}<v>${safeNumber(value)}</v></c>`;
 const split=(r:number,net:number,style=2)=>{const share=Math.sign(net)*Math.round((Math.abs(net)*0.7+1e-9)*100)/100;return number('E'+r,share,`ROUND(D${r}*70%,2)`,style)+number('F'+r,Math.round((net-share)*100)/100,`ROUND(D${r}-E${r},2)`,style);};
 const period=`${from} to ${to}`;
 function detailSheet(rows:BonusExportRow[],kind:'Deposit'|'WDR'){
  const headings=['Date','Agency','Sub-agency','Username',kind==='Deposit'?'Deposit Amount':'Withdrawal Amount',kind==='Deposit'?'Deposit Bonus':'WDR Reverse Bonus','Remarks'];
  const output=[`<row r="1" ht="30" customHeight="1">${text('A1',`NB Dashboard · ${kind} Bonus Details`,3)}</row>`,`<row r="2">${text('A2',period,6)}</row>`,`<row r="3">${text('A3',`${rows.length} transactions · Only transactions with a non-zero bonus`,6)}</row>`,`<row r="4" ht="24" customHeight="1">${headings.map((h,i)=>text(String.fromCharCode(65+i)+'4',h,1)).join('')}</row>`];
  rows.forEach((record,index)=>{const r=index+5;output.push(`<row r="${r}">${text('A'+r,record.isoDate||record.date)}${text('B'+r,parentAgency(record.agency)||'Awaiting agency')}${text('C'+r,subAgencyNames(parentAgency(record.agency)).find(name=>name===record.agency.trim().toUpperCase().replace(/\s+/g,' '))||'')}${text('D'+r,record.client||'Unassigned')}${number('E'+r,record.amount)}${number('F'+r,bonus(record))}${text('G'+r,record.remarks||'')}</row>`);
  });
  const end=rows.length+5,amount=rows.reduce((n,r)=>n+safeNumber(r.amount),0),total=rows.reduce((n,r)=>n+bonus(r),0);
  output.push(`<row r="${end}" ht="23" customHeight="1">${Array.from({length:7},(_,i)=>i===4?number('E'+end,amount,rows.length?`SUM(E5:E${end-1})`:'0',5):i===5?number('F'+end,total,rows.length?`SUM(F5:F${end-1})`:'0',5):text(String.fromCharCode(65+i)+end,i===0?'Total':'',4)).join('')}</row>`);
  return {totalRow:end,total,content:`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:G${end}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="19"/><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="2" width="24" customWidth="1"/><col min="3" max="3" width="24" customWidth="1"/><col min="4" max="4" width="29" customWidth="1"/><col min="5" max="6" width="23" customWidth="1"/><col min="7" max="7" width="24" customWidth="1"/></cols><sheetData>${output.join('')}</sheetData><autoFilter ref="A4:G${Math.max(4,end-1)}"/><mergeCells count="3"><mergeCell ref="A1:G1"/><mergeCell ref="A2:G2"/><mergeCell ref="A3:G3"/></mergeCells><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9"/></worksheet>`};
 }
 const deposit=detailSheet(dep,'Deposit'),withdrawal=detailSheet(wdr,'WDR');
 const summary=[`<row r="1" ht="30" customHeight="1">${text('A1','NB Dashboard · Bonus Summary',3)}</row>`,`<row r="2">${text('A2',period,6)}</row>`,`<row r="3">${text('A3',`Deposit: ${dep.length} transactions · WDR: ${wdr.length} transactions · Details in separate tabs`,6)}</row>`,`<row r="4" ht="24" customHeight="1">${['Agency','Deposit Bonus','WDR Reverse Bonus','Net Bonus (100%)','70% Share','30% Share'].map((v,i)=>text('ABCDEF'[i]+'4',v,1)).join('')}</row>`];
 agencies.forEach((a,i)=>{const r=i+5;summary.push(`<row r="${r}">${text('A'+r,a.name)}${number('B'+r,a.deposit,dep.length?`SUMIF(Deposit!$B$5:$B$${deposit.totalRow-1},SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(A${r},"~","~~"),"*","~*"),"?","~?"),Deposit!$F$5:$F$${deposit.totalRow-1})`:'0')}${number('C'+r,a.withdrawal,wdr.length?`SUMIF(WDR!$B$5:$B$${withdrawal.totalRow-1},SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(A${r},"~","~~"),"*","~*"),"?","~?"),WDR!$F$5:$F$${withdrawal.totalRow-1})`:'0')}${number('D'+r,a.net,`B${r}-C${r}`)}${split(r,a.net)}</row>`);});
 const end=agencies.length+5;summary.push(`<row r="${end}" ht="23" customHeight="1">${text('A'+end,'Total',4)}${number('B'+end,deposit.total,`Deposit!F${deposit.totalRow}`,5)}${number('C'+end,withdrawal.total,`WDR!F${withdrawal.totalRow}`,5)}${number('D'+end,deposit.total-withdrawal.total,`B${end}-C${end}`,5)}${split(end,deposit.total-withdrawal.total,5)}</row>`);
 const recap=end+3;summary.push(`<row r="${recap}">${text('A'+recap,'Total Deposit Bonus',4)}${number('B'+recap,deposit.total,`Deposit!F${deposit.totalRow}`,5)}</row>`,`<row r="${recap+1}">${text('A'+(recap+1),'Total WDR Reverse Bonus',4)}${number('B'+(recap+1),withdrawal.total,`WDR!F${withdrawal.totalRow}`,5)}</row>`,`<row r="${recap+2}">${text('A'+(recap+2),'Net Bonus',4)}${number('B'+(recap+2),deposit.total-withdrawal.total,`B${recap}-B${recap+1}`,5)}</row>`);
 const breakdown=recap+5;
 let lastSummaryRow=recap+2;
 const parents=agencies.filter(a=>subAgencyNames(a.name).length);
 if(parents.length){
  summary.push(`<row r="${breakdown}">${text('A'+breakdown,'FDB agency breakdown · included in totals above',4)}</row>`);
  const header=breakdown+1;
  summary.push(`<row r="${header}">${['Agency / Sub-agency','Deposit Bonus','WDR Reverse Bonus','Net Bonus (100%)','70% Share','30% Share'].map((v,i)=>text('ABCDEF'[i]+header,v,1)).join('')}</row>`);
  lastSummaryRow=header;
  for(const parent of parents){
   for(const label of [parent.name,...subAgencyNames(parent.name)]){
    const own=label===parent.name;
    const child=own?'':label;
    const sum=(rows:BonusExportRow[])=>rows.reduce((n,row)=>n+(parentAgency(row.agency)===parent.name&&(subAgencyNames(parent.name).find(name=>name===row.agency.trim().toUpperCase().replace(/\s+/g,' '))||'')===child?bonus(row):0),0);
    const depBonus=sum(dep),wdrBonus=sum(wdr),net=depBonus-wdrBonus,r=++lastSummaryRow;
    const formula=(tab:string,count:number)=>count?`SUMIFS(${tab}!$F$5:$F$${count+4},${tab}!$B$5:$B$${count+4},"${parent.name}",${tab}!$C$5:$C$${count+4},"${child}")`:'0';
    summary.push(`<row r="${r}">${text('A'+r,own?label+' (own entries)':label+' → '+parent.name)}${number('B'+r,depBonus,formula('Deposit',dep.length))}${number('C'+r,wdrBonus,formula('WDR',wdr.length))}${number('D'+r,net,`B${r}-C${r}`)}${split(r,net)}</row>`);
   }
  }
 }
 const files:Record<string,string>={};const base=bonusWorkbook([],'',''),view=new DataView(base.buffer);let offset=0;while(view.getUint32(offset,true)===0x04034b50){const size=view.getUint32(offset+18,true),length=view.getUint16(offset+26,true),start=offset+30+length;files[new TextDecoder().decode(base.slice(offset+30,start))]=new TextDecoder().decode(base.slice(start,start+size));offset=start+size;}
 files['[Content_Types].xml']=files['[Content_Types].xml'].replace('</Types>','<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 files['xl/workbook.xml']='<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Deposit" sheetId="2" r:id="rId3"/><sheet name="WDR" sheetId="3" r:id="rId4"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>';
 files['xl/_rels/workbook.xml.rels']=files['xl/_rels/workbook.xml.rels'].replace('</Relationships>','<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>');
 files['xl/worksheets/sheet1.xml']=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:F${lastSummaryRow}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols><col min="1" max="1" width="38" customWidth="1"/><col min="2" max="6" width="25" customWidth="1"/></cols><sheetData>${summary.join('')}</sheetData><autoFilter ref="A4:F${Math.max(4,end-1)}"/><mergeCells count="3"><mergeCell ref="A1:F1"/><mergeCell ref="A2:F2"/><mergeCell ref="A3:F3"/></mergeCells></worksheet>`;
 files['xl/worksheets/sheet2.xml']=deposit.content;files['xl/worksheets/sheet3.xml']=withdrawal.content;
 files['xl/styles.xml']='<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><color rgb="FF31445E"/><name val="Calibri"/></font><font><b/><sz val="18"/><color rgb="FF24466E"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF24466E"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF7A8DA8"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF315D91"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="hair"><color rgb="FFE3EAF4"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8"><xf fontId="0" borderId="1" applyBorder="1"/><xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="0" borderId="1" numFmtId="4" applyNumberFormat="1" applyBorder="1"/><xf fontId="1" applyFont="1"/><xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="3" fillId="3" borderId="1" numFmtId="4" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/><xf fontId="4" applyFont="1"/><xf fontId="0" borderId="1" numFmtId="1" applyNumberFormat="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip(files);
}

export function paymentReportWorkbook(sheets:{name:string;headings:string[];records:(string|number)[][];sectionRows?:number[]}[],period:string){
 const files:Record<string,string>={}, names=new Set<string>(), tabs:string[]=[], rels:string[]=[], overrides:string[]=[];
 for(const [index,sheet] of sheets.entries()){
  const n=index+1, root=sheet.name.replace(/[\\/?*\[\]:]/g,' ').replace(/^'+|'+$/g,'').trim()||'Report';
  let name=root.slice(0,31), suffix=1;
  while(names.has(name.toUpperCase())){const tail=' '+(++suffix);name=root.slice(0,31-tail.length)+tail;}
  names.add(name.toUpperCase());
  const raw=reportWorkbook(name,sheet.headings,sheet.records,period), view=new DataView(raw.buffer), decoder=new TextDecoder();
  let offset=0;
  while(view.getUint32(offset,true)===0x04034b50){
   const size=view.getUint32(offset+18,true),length=view.getUint16(offset+26,true),pos=offset+30+length;
   const path=decoder.decode(raw.subarray(offset+30,pos));
   if(path==='xl/worksheets/sheet1.xml')files['xl/worksheets/sheet'+n+'.xml']=stylePaymentSheet(decoder.decode(raw.subarray(pos,pos+size)),sheet);
   else if(index===0)files[path]=decoder.decode(raw.subarray(pos,pos+size));
   offset=pos+size;
  }
  tabs.push(`<sheet name="${xml(name)}" sheetId="${n}" r:id="rIdSheet${n}"/>`);
  rels.push(`<Relationship Id="rIdSheet${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`);
  if(n>1)overrides.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
 }
 files['xl/workbook.xml']=files['xl/workbook.xml'].replace(/<sheets>.*?<\/sheets>/,`<sheets>${tabs.join('')}</sheets>`);
 files['xl/_rels/workbook.xml.rels']=files['xl/_rels/workbook.xml.rels'].replace(/<Relationship Id="rId1"[^>]*\/>/,rels.join(''));
 files['[Content_Types].xml']=files['[Content_Types].xml'].replace('</Types>',overrides.join('')+'</Types>');
 files['xl/styles.xml']='<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><color rgb="FF31445E"/><name val="Calibri"/></font><font><b/><sz val="18"/><color rgb="FF24466E"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF24466E"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF7A8DA8"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF315D91"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="hair"><color rgb="FFE3EAF4"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9"><xf fontId="0" borderId="1" applyBorder="1"/><xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="0" borderId="1" numFmtId="4" applyNumberFormat="1" applyBorder="1"/><xf fontId="1" applyFont="1"/><xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="3" fillId="3" borderId="1" numFmtId="4" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/><xf fontId="4" applyFont="1"/><xf fontId="0" borderId="1" numFmtId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="3" fillId="3" borderId="1" numFmtId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip(files);
}

function stylePaymentSheet(source:string,sheet:{headings:string[];records:(string|number)[][];sectionRows?:number[]}){
 const last=String.fromCharCode(64+sheet.headings.length);
 const sections=new Set(sheet.sectionRows??[]);
 const merges=['A1:'+last+'1','A2:'+last+'2'];
 let output=source.replace('<sheetView workbookViewId="0">','<sheetView workbookViewId="0" showGridLines="0">');
 output=output.replace(/<row r="(\d+)">([\s\S]*?)<\/row>/g,(_,num:string,cells:string)=>{
  const n=Number(num), index=n-5, section=sections.has(index), total=sheet.records[index]?.[0]==='Agency total';
  const height=n===1?34:n===2?23:n===4||section?25:total?23:19;
  if(section)merges.push('A'+n+':'+last+n);
  const styled=cells.replace(/<c r="([A-Z]+)\d+"[^>]*>/g,(cell:string,col:string)=>{
   const count=/count/i.test(sheet.headings[col.charCodeAt(0)-65]||'');
   const numeric=!cell.includes('inlineStr');
   const style=n===1?3:n===2?6:n===4||section?1:total?(numeric?(count?8:5):4):numeric?(count?7:2):0;
   return cell.replace(/s="\d+"/,'s="'+style+'"');
  });
  return '<row r="'+n+'" ht="'+height+'" customHeight="1">'+styled+'</row>';
 });
 if(sheet.sectionRows)output=output.replace(/<autoFilter[^>]*\/>/,'');
 return output.replace('</worksheet>','<mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells></worksheet>');
}
