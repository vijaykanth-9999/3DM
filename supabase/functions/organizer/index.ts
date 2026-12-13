import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import ExcelJS from 'npm:exceljs@4.4.0';
import {Buffer} from 'node:buffer';
import {parse as parseCSV} from 'npm:csv-parse@5.6.0/sync';
import {validateRows,rowsFromMatrix,checkZip,buildEmail,GMAIL_SENDER,GMAIL_DISPLAY_NAME,gmailAccessToken,sendGmail,isEmailAddress,ORGANIZER_TEST_RECIPIENT,organizerTestAllowed,buildSampleEmail} from '../_shared/core.mjs';
const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const configuredOrigins=[...new Set(['https://threedm-secret-santa-2026.onrender.com',...(Deno.env.get('APP_ORIGINS')||'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s=>s.trim()).filter(Boolean)])];
// Organizer explicitly approved employee delivery on 2026-12-13.
// Approval supersedes the previous pending-approval ENABLE_LIVE_EMAILS flag.
// DISABLE_LIVE_EMAILS=true remains an immediate server-side stop switch.
const EMAIL_SENDING_APPROVED=true;
function liveSendingEnabled(){return EMAIL_SENDING_APPROVED&&Deno.env.get('DISABLE_LIVE_EMAILS')!=='true';}
// Explicit approval for organizer-only fictional sample tests; live delivery remains disabled.
const ORGANIZER_TEST_SENDING_APPROVED=true;
function organizerTestEnabled(email:string|undefined){
 return organizerTestAllowed(email,ORGANIZER_TEST_SENDING_APPROVED,Deno.env.get('DISABLE_ORGANIZER_TEST_EMAILS'));
}
function gmailConfig(){return {client_id:Deno.env.get('GMAIL_CLIENT_ID'),client_secret:Deno.env.get('GMAIL_CLIENT_SECRET'),refresh_token:Deno.env.get('GMAIL_REFRESH_TOKEN')};}
function gmailConfigured(){return Object.values(gmailConfig()).every(Boolean);}
const adminClient=()=>createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
async function rpc(c:any,name:string,args:Record<string,unknown>={}){const {data,error}=await c.rpc(name,args);if(error)throw Error(error.message);return data;}
async function guardedSend(to:string,email:any,token:string,mode:'test'|'live'='live'){
 if(mode==='test'){
  if(to!==ORGANIZER_TEST_RECIPIENT||!organizerTestEnabled(to))throw Error('Test sending is restricted to the designated organizer inbox.');
 }else if(!liveSendingEnabled())throw Error('Employee email sending is disabled pending separate approval.');
 return await sendGmail(to,email,token);
}
async function parseFile(name:string,base64:string){
 if(typeof name!=='string'||typeof base64!=='string'||base64.length>2_800_000)throw Error('File limit: 2 MB.');
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)); if(bytes.length>2*1024*1024)throw Error('File limit: 2 MB.');
 let matrix:unknown[][];
 if(/\.csv$/i.test(name)){
  matrix=parseCSV(new TextDecoder('utf-8',{fatal:true}).decode(bytes),{bom:true,cast:false,relax_column_count:true,max_record_size:160000,on_record:(record:string[],context:any)=>{if(context.records>251||record.length>40)throw Error('Maximum 250 data rows and 40 columns.');return record;}});
 }else if(/\.xlsx$/i.test(name)){
  checkZip(bytes);
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(bytes) as any);
  const sheet=wb.worksheets[0];if(!sheet)throw Error('Empty workbook.');
  if(sheet.rowCount>251||sheet.columnCount>40)throw Error('Maximum 250 data rows and 40 columns.');
  matrix=Array.from({length:sheet.rowCount},(_,r)=>Array.from({length:sheet.columnCount},(_,c)=>{
   const cell=sheet.getCell(r+1,c+1);const value=cell.value;
   if(value&&typeof value==='object'&&('formula' in value||'sharedFormula' in value))throw Error('Formulas are not allowed. Paste values only.');
   if(value&&typeof value==='object'&&'richText' in value)return value.richText.map((t:any)=>t.text).join('');
   return typeof value==='string'?value:'';
  }));
 }else throw Error('Only .xlsx and .csv are supported.');
 if(matrix.length>251||matrix.some(r=>r.length>40))throw Error('Maximum 250 data rows and 40 columns.');
 return rowsFromMatrix(matrix);
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':configuredOrigins.includes(origin)?origin:'','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const out=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!configuredOrigins.includes(origin))return out({error:'Origin not allowed'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return out({error:'POST required'},405);
 const auth=req.headers.get('Authorization');if(!auth?.startsWith('Bearer '))return out({error:'Login required'},401);
 const c=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authErr}=await c.auth.getUser(auth.slice(7));if(authErr||!user)return out({error:'Invalid session'},401);
 let profile;try{profile=await rpc(c,'my_portal')}catch{return out({error:'Organizer access required'},403)}if(profile.role!=='admin')return out({error:'Organizer access required'},403);
 try {
  if(Number(req.headers.get('content-length')||0)>3_000_000)throw Error('Request too large.');const raw=await req.text();if(raw.length>3_000_000)throw Error('Request too large.');const b=JSON.parse(raw);const action=b.action;
  if(action==='integration_status'||action==='verify_gmail'){
   const configured=gmailConfigured();let verified=false;
   if(action==='verify_gmail'){await rpc(c,'admin_rate',{p_bucket:'verify_gmail',p_limit:5});await gmailAccessToken(gmailConfig());verified=true;}
   return out({provider:'Gmail',sender:GMAIL_DISPLAY_NAME+' <'+GMAIL_SENDER+'>',gmail_configured:configured,gmail_verified:verified,test_sending_enabled:configured&&organizerTestEnabled(user.email),live_sending_enabled:configured&&liveSendingEnabled()});
  }
  if(action==='preview_import'||action==='import'){
   await rpc(c,'admin_rate',{p_bucket:'import',p_limit:10});const snap=await rpc(c,'admin_snapshot');
   const rows=validateRows(action==='preview_import'?await parseFile(b.filename,b.base64):b.rows,snap.participants,user.email);if(action==='preview_import')return out({rows});
   if(rows.some(r=>r.errors.length))return out({rows,error:'Fix validation errors before importing.'},422);
   return out({count:await rpc(c,'admin_import',{p_rows:rows})});
  }
  if(action==='template'||action==='export'){
   const wb=new ExcelJS.Workbook(); let data:unknown[][];
   if(action==='template')data=[['Employee Name','Employee Email','Character Name','Character Clue']];
   else{const snap=await rpc(c,'admin_snapshot');data=[['Gift Giver','Gift Giver Email','Gift Receiver (PRIVATE)','Assigned Character','Character Clue','Email Status','Sent At'],...snap.assignments.map((r:any)=>[r.giver,r.giver_email,r.recipient,r.character_name,r.character_clue,r.email_status,r.sent_at])];}
   const sheet=wb.addWorksheet('Secret Santa');for(const row of data)sheet.addRow(row);
   const file=await wb.xlsx.writeBuffer();
   return out({base64:Buffer.from(file as any).toString('base64'),filename:action==='template'?'3dm-participant-template.xlsx':'3dm-private-assignments.xlsx'});
  }
  if(action==='provision')return out({error:'Employee accounts are not required. Assignments are sent by email only.'},410);
  if(action==='preview_sample')return out(buildSampleEmail(await rpc(c,'event_info')));
  if(action==='test_email'){
   if(b.confirmation!=='SEND TEST')throw Error('Test send requires SEND TEST confirmation.');
   if(!organizerTestEnabled(user.email))throw Error('Test sending is restricted to the designated organizer inbox.');
   await rpc(c,'admin_rate',{p_bucket:'test',p_limit:5});
   const email=buildSampleEmail(await rpc(c,'event_info'));
   const token=await gmailAccessToken(gmailConfig());
   return out(await guardedSend(ORGANIZER_TEST_RECIPIENT,{...email,subject:'[TEST] '+email.subject},token,'test'));
  }
  if(action==='preview_email'){
   const snap=await rpc(c,'admin_snapshot');const row=snap.assignments.find((r:any)=>r.id===b.assignment_id);if(!row)throw Error('Assignment not found.');
   return out(buildEmail({employee_name:row.giver,character_name:row.character_name,character_clue:row.character_clue},snap.settings));
  }
  if(action==='send_email'){
   if(b.confirmation!=='SEND')throw Error('Send requires explicit SEND confirmation.');if(!liveSendingEnabled())throw Error('Live employee sends are disabled pending separate approval.');await rpc(c,'admin_rate',{p_bucket:'email',p_limit:300});
   const snap=await rpc(c,'admin_snapshot');const match=snap.assignments.find((r:any)=>r.id===b.assignment_id&&r.locked);if(!match||!isEmailAddress(match.giver_email)||!snap.validation.valid)throw Error('Valid locked mystery assignment required.');buildEmail({employee_name:match.giver,character_name:match.character_name,character_clue:match.character_clue},snap.settings);const token=await gmailAccessToken(gmailConfig());const svc=adminClient();
   const row=await rpc(svc,'service_claim',{p_assignment:b.assignment_id,p_admin:user.id});const email=buildEmail(row,row.event);
   const result=await guardedSend(row.email,email,token);
   await rpc(svc,'service_finish',{p_assignment:row.id,p_token:row.token,p_status:result.status,p_message:result.message,p_error:result.error});return out(result);
  }
  return out({error:'Unknown action'},400);
 }catch(e){return out({error:e instanceof Error?e.message:'Request failed'},400);}
});