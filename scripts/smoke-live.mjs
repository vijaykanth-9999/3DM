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
 {name:'Public event settings',path:'/rest/v1/rpc/event_info',body:{},ok:async r=>r.ok&&(await r.json()).event_name==='3DM Secret Santa 2026'},
 {name:'Organizer rejects anonymous access',path:'/functions/v1/organizer',body:{action:'template'},ok:async r=>[401,403].includes(r.status)},
 {name:'Webhook rejects unsigned events',path:'/functions/v1/resend-webhook',body:{},ok:async r=>r.status===401},
];
let failures=0;
for(const check of checks){try{const r=await fetch(url+check.path,{method:'POST',headers,body:JSON.stringify(check.body),signal:AbortSignal.timeout(12000)});const pass=await check.ok(r);console.log((pass?'PASS ':'FAIL ')+check.name+' (HTTP '+r.status+')');if(!pass)failures++;}catch(e){console.log('FAIL '+check.name+': '+(e.cause?.code||e.message));failures++;}}
process.exitCode=failures?1:0;
