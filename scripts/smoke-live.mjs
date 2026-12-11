// Public read-only smoke checks. No authentication, mutation or email.
import {readFileSync,existsSync} from 'node:fs';
const file=new URL('../.env.local',import.meta.url);
const local=existsSync(file)?Object.fromEntries(readFileSync(file,'utf8').split(/\r?\n/).filter(s=>s&&!s.startsWith('#')&&s.includes('=')).map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)])):{};
const env={...local,...process.env};
const url=env.VITE_SUPABASE_URL?.replace(/\/$/,'');
const key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!url||!key)throw new Error('Missing public configuration.');
const headers={apikey:key,'Content-Type':'application/json'};
const checks=[
 {name:'Public event settings',path:'/rest/v1/rpc/event_info',body:{},ok:async r=>{if(!r.ok)return false;const v=await r.json();return !!v&&['event_name','event_date','gift_submission_deadline','timezone','gift_budget'].every(k=>typeof v[k]==='string')&&v.event_name.trim().length>0&&Number.isFinite(Date.parse(v.event_date))&&/^\d{4}-\d{2}-\d{2}$/.test(v.gift_submission_deadline)&&v.timezone.trim().length>0;}},
 {name:'Organizer rejects anonymous access',path:'/functions/v1/organizer',body:{action:'template'},ok:async r=>[401,403].includes(r.status)},
 {name:'Webhook rejects unsigned events',path:'/functions/v1/resend-webhook',body:{},ok:async r=>r.status===401},
];
let failures=0;
for(const check of checks){try{const r=await fetch(url+check.path,{method:'POST',headers,body:JSON.stringify(check.body),signal:AbortSignal.timeout(12000)});const pass=await check.ok(r);console.log((pass?'PASS ':'FAIL ')+check.name+' (HTTP '+r.status+')');if(!pass)failures++;}catch(e){console.log('FAIL '+check.name+': '+(e.cause?.code||e.message));failures++;}}

const siteOrigin='https://threedm-secret-santa-2026.onrender.com';
for(const [name,origin,allowed] of [['Authorized site preflight',siteOrigin,true],['Unapproved site preflight','https://unauthorized.example.invalid',false]]){
 try{
  const r=await fetch(url+'/functions/v1/organizer',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,apikey,content-type'},signal:AbortSignal.timeout(12000)});
  const allowOrigin=r.headers.get('access-control-allow-origin');
  const allowHeaders=(r.headers.get('access-control-allow-headers')||'').toLowerCase().split(',').map(s=>s.trim());
  const allowMethods=(r.headers.get('access-control-allow-methods')||'').toUpperCase().split(',').map(s=>s.trim());
  const pass=allowed?r.ok&&allowOrigin===origin&&['authorization','apikey','content-type'].every(h=>allowHeaders.includes(h))&&allowMethods.includes('POST'):allowOrigin!==origin&&allowOrigin!=='*';
  console.log((pass?'PASS ':'FAIL ')+name+' (HTTP '+r.status+')');if(!pass)failures++;
 }catch(e){console.log('FAIL '+name+': '+(e.cause?.code||e.message));failures++;}
}
process.exitCode=failures?1:0;
