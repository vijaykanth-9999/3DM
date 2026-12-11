export interface EventInfo {event_name:string;event_date:string;gift_submission_deadline:string;timezone:string;gift_budget:string;email_sender?:string;presentation_title?:string;assignments_locked?:boolean;}
export interface Participant {id:string;employee_name:string;email:string;character_name:string;character_clue:string;account_ready:boolean;}
export interface Row {employee_name:string;email:string;character_name:string;character_clue:string;row?:number;errors?:string[];}
export interface Assignment {id:string;participant_id:string;giver:string;giver_email:string;recipient:string;character_name:string;character_clue:string;email_status:string;gift_status:string;submission_date:string|null;remarks:string;sent_at:string|null;delivered_at:string|null;error_message:string|null;locked:boolean;}
export interface Snapshot {settings:EventInfo;participants:Participant[];assignments:Assignment[];validation:Record<string,number|boolean>;audit:{action:string;created_at:string;detail:unknown}[];}
export interface Portal {role:'admin'|'employee';name:string;character_name?:string|null;character_clue?:string|null;event?:EventInfo;}
export const defaults:EventInfo={event_name:'3DM Secret Santa 2026',event_date:'2026-12-24T18:00:00+05:30',gift_submission_deadline:'2026-12-23',timezone:'Asia/Kolkata',gift_budget:'Within the agreed budget'};
const env=(import.meta as ImportMeta & {env?:Record<string,string>}).env||{};
const base=(env.VITE_SUPABASE_URL||'').replace(/\/$/,'');const key=env.VITE_SUPABASE_PUBLISHABLE_KEY||'';
export const configured=/^https?:\/\//.test(base)&&!base.includes('YOUR_PROJECT')&&!!key&&!key.startsWith('YOUR_');
export class ApiError extends Error {constructor(message:string,public status:number,public payload:any){super(message);}}
type Session={access_token:string;refresh_token:string;expires_at:number;expires_in?:number};let session:Session|null=null;
try{const saved=sessionStorage.getItem('santa-session');if(saved)session=JSON.parse(saved);}catch{}
function persist(s:Session|null){session=s;try{if(s)sessionStorage.setItem('santa-session',JSON.stringify(s));else sessionStorage.removeItem('santa-session');}catch{/* Memory-only session if browser storage is unavailable. */}}
async function request<T>(path:string,body?:unknown,token?:string):Promise<T>{
 if(!configured)throw Error('Connect Supabase using .env.local before signing in.');
 const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}: {})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 let data:any;try{data=await res.json();}catch{data=null;}if(!res.ok)throw new ApiError(data?.message||data?.error_description||data?.msg||data?.error||`Request failed (${res.status})`,res.status,data);return data as T;
}
function save(s:Session){persist({...s,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)});}
let refreshing:Promise<string>|null=null;
async function token(){if(!session)throw Error('Sign in required.');if(session.expires_at> Date.now()/1000+60)return session.access_token;if(!refreshing){refreshing=(async()=>{try{const s=await request<Session>('/auth/v1/token?grant_type=refresh_token',{refresh_token:session!.refresh_token});save(s);return s.access_token;}catch(e){persist(null);throw e;}finally{refreshing=null;}})();}return refreshing;}
export const api={hasSession:()=>!!session,
 event:()=>request<EventInfo>('/rest/v1/rpc/event_info',{}),
 password:async(email:string,password:string)=>save(await request<Session>('/auth/v1/token?grant_type=password',{email,password})),
 otp:(email:string)=>request('/auth/v1/otp',{email,create_user:false}),
 verify:async(email:string,code:string)=>save(await request<Session>('/auth/v1/verify',{email,token:code,type:'email'})),
 logout:async()=>{try{if(session)await request('/auth/v1/logout',{},session.access_token);}finally{persist(null);}},
 clear:()=>persist(null),
 rpc:async<T=unknown>(name:string,args:unknown={})=>request<T>('/rest/v1/rpc/'+name,args,await token()),
 edge:async<T=any>(action:string,args:Record<string,unknown>={})=>request<T>('/functions/v1/organizer',{action,...args},await token()),
};
export function displayDate(v:string,timezone='Asia/Kolkata'){return new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:v.length===10?'UTC':timezone}).format(new Date(v.length===10?v+'T12:00:00Z':v));}
export function csvCell(v:unknown){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
export function downloadCSV(name:string,headers:string[],rows:unknown[][]){const blob=new Blob(['\uFEFF'+[headers,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
