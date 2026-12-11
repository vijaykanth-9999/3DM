import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import ExcelJS from 'npm:exceljs@4.4.0';
import {Buffer} from 'node:buffer';
import {parse as parseCSV} from 'npm:csv-parse@5.6.0/sync';
import {validateRows,rowsFromMatrix,checkZip,buildEmail,classifyResend} from '../_shared/core.mjs';
const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const configuredOrigins=[...new Set(['https://threedm-secret-santa-2026.onrender.com',...(Deno.env.get('APP_ORIGINS')||'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s=>s.trim()).filter(Boolean)])];
const EMAIL_SENDING_APPROVED=false;
const ORGANIZER_TEST_RECIPIENT='vijaykanth2023@gmail.com';
function organizerTestEnabled(email:string|undefined){
 return email?.trim().toLowerCase()===ORGANIZER_TEST_RECIPIENT && Deno.env.get('ENABLE_TEST_EMAILS')!=='false';
}
function testSender(){
 const from=required('RESEND_FROM').trim();
 if(from!=='onboarding@resend.dev' && from!=='3DM Secret Santa <onboarding@resend.dev>')throw Error('For organizer testing, set RESEND_FROM to 3DM Secret Santa <onboarding@resend.dev>.');
 return from;
}
const adminClient=()=>createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
function required(name:string){const v=Deno.env.get(name);if(!v)throw Error(name+' is not configured.');return v;}
async function rpc(c:any,name:string,args:Record<string,unknown>={}){const {data,error}=await c.rpc(name,args);if(error)throw Error(error.message);return data;}
async function send(to:string,email:any,from:string,idempotency:string,mode:'test'|'live'='live'){
 if(mode==='test'){
  if(!organizerTestEnabled(to)||from!==testSender()||!idempotency.startsWith('test-'))throw Error('Only the approved organizer test destination is allowed.');
 }else if(!EMAIL_SENDING_APPROVED||Deno.env.get('ENABLE_LIVE_EMAILS')!=='true')throw Error('Employee email sending is disabled pending separate approval.');
 const key=required('RESEND_API_KEY');
 try {const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':idempotency},body:JSON.stringify({...email,from,to:[to]}),signal:AbortSignal.timeout(15000)});let body={};try{body=await res.json()}catch{}return classifyResend(res.status,body);}
 catch{return {status:'uncertain',message:null,error:'Network outcome uncertain; verify Resend before retry.'};}
}
function sender(s:string){const from=required('RESEND_FROM');if(s&&s!==from)throw Error('Event sender must match the verified RESEND_FROM secret.');return from;}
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
  if(action==='integration_status'){
   const from=Deno.env.get('RESEND_FROM')||'';
   return out({resend_key_configured:!!Deno.env.get('RESEND_API_KEY'),sender_configured:!!from,test_domain:from.includes('onboarding@resend.dev'),webhook_secret_configured:!!Deno.env.get('RESEND_WEBHOOK_SECRET'),test_sending_enabled:organizerTestEnabled(user.email)&&!!Deno.env.get('RESEND_API_KEY')&&['onboarding@resend.dev','3DM Secret Santa <onboarding@resend.dev>'].includes(from.trim()),live_sending_enabled:EMAIL_SENDING_APPROVED&&Deno.env.get('ENABLE_LIVE_EMAILS')==='true'});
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
   else{const snap=await rpc(c,'admin_snapshot');data=[['Gift Giver','Gift Giver Email','Gift Recipient','Assigned Character','Character Clue','Email Status','Sent At','Delivered At','Gift Status','Submission Date','HR Remarks'],...snap.assignments.map((r:any)=>[r.giver,r.giver_email,r.recipient,r.character_name,r.character_clue,r.email_status,r.sent_at,r.delivered_at,r.gift_status,r.submission_date,r.remarks])];}
   const sheet=wb.addWorksheet('Secret Santa');for(const row of data)sheet.addRow(row);
   const file=await wb.xlsx.writeBuffer();
   return out({base64:Buffer.from(file as any).toString('base64'),filename:action==='template'?'3dm-participant-template.xlsx':'3dm-private-assignments.xlsx'});
  }
  if(action==='provision'){
   await rpc(c,'admin_rate',{p_bucket:'provision',p_limit:20});const snap=await rpc(c,'admin_snapshot');const targets=snap.participants.filter((p:any)=>!p.account_ready).slice(0,10);const results=[];
   for(const p of targets){const {error}=await adminClient().auth.admin.createUser({email:p.email,email_confirm:true});results.push({email:p.email,ok:!error,error:error?'Could not provision. Check Auth users for an existing unconfirmed account.':null});}
   return out({results,remaining:Math.max(0,snap.participants.filter((p:any)=>!p.account_ready).length-targets.length)});
  }
  if(action==='preview_email'||action==='test_email'){
   const snap=await rpc(c,'admin_snapshot');const row=snap.assignments.find((r:any)=>r.id===b.assignment_id);if(!row)throw Error('Assignment not found.');
   const email=buildEmail({employee_name:row.giver,character_name:row.character_name,character_clue:row.character_clue},snap.settings);
   if(action==='preview_email')return out({subject:email.subject,text:email.text});
   if(b.confirmation!=='SEND TEST')throw Error('Test send requires SEND TEST confirmation.');if(!organizerTestEnabled(user.email))throw Error('Test sends are restricted to the designated organizer; ENABLE_TEST_EMAILS=false also disables tests.');await rpc(c,'admin_rate',{p_bucket:'test',p_limit:5});
   return out(await send(ORGANIZER_TEST_RECIPIENT,{...email,subject:'[TEST — Organizer only] '+email.subject},testSender(),'test-'+crypto.randomUUID(),'test'));
  }
  if(action==='send_email'){
   if(b.confirmation!=='SEND')throw Error('Send requires explicit SEND confirmation.');if(!EMAIL_SENDING_APPROVED||Deno.env.get('ENABLE_LIVE_EMAILS')!=='true')throw Error('Live employee sends are disabled pending separate approval.');await rpc(c,'admin_rate',{p_bucket:'email',p_limit:300});
   required('RESEND_API_KEY');const snap=await rpc(c,'admin_snapshot');const from=sender(snap.settings.email_sender);const svc=adminClient();
   const row=await rpc(svc,'service_claim',{p_assignment:b.assignment_id,p_admin:user.id});const email=buildEmail(row,row.event);
   const result=await send(row.email,email,from,'santa-'+row.id+'-'+row.attempt);
   await rpc(svc,'service_finish',{p_assignment:row.id,p_token:row.token,p_status:result.status,p_message:result.message,p_error:result.error});return out(result);
  }
  return out({error:'Unknown action'},400);
 }catch(e){return out({error:e instanceof Error?e.message:'Request failed'},400);}
});