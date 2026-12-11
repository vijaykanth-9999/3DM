export const HEADERS=['Employee Name','Employee Email'];
export function validateRows(input, existing=[], organizer='') {
 if(!Array.isArray(input)||input.length<1||input.length>250)throw Error('Provide 1–250 people.');
 if(existing.length+input.length>250)throw Error('Maximum 250 people.');
 const emails=new Set(existing.map(x=>x.email.trim().toLowerCase()));
 return input.map((raw,i)=>{
  const str=x=>typeof x==='string'?x:'';
  const row={employee_name:str(raw?.employee_name).trim(),email:str(raw?.email).trim().toLowerCase()};
  const errors=[];
  if(!row.employee_name||row.employee_name.length>150)errors.push('Name required (max 150).');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)||row.email.length>254)errors.push('Invalid email.');
  if(row.email===organizer.trim().toLowerCase())errors.push('Organizer login account cannot participate.');
  if(emails.has(row.email))errors.push('Duplicate email.');
  emails.add(row.email);
  return {...row,row:i+2,errors};
 });
}
export function rowsFromMatrix(matrix) {
 if(!Array.isArray(matrix)||matrix.length<2)throw Error('Spreadsheet has no records.');
 const headers=matrix[0].map(x=>String(x??'').replace(/^\uFEFF/,'').trim().toLowerCase());
 const aliases=[['employee name','name','participant name','full name'],['employee email','email','email address','work email']];
 const matches=aliases.map(a=>headers.map((h,i)=>a.includes(h)?i:-1).filter(i=>i>=0));
 if(matches.some(m=>m.length!==1))throw Error('Provide one Name column and one Email column (Employee Name / Employee Email also accepted).');
 return matrix.slice(1).filter(r=>r.some(x=>String(x??'').trim()!=='')).map(r=>Object.fromEntries(['employee_name','email'].map((k,i)=>[k,typeof r[matches[i][0]]==='string'?r[matches[i][0]]:''])));
}
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function dateLabel(value,timezone='Asia/Kolkata') {const date=new Date(value.length===10?value+'T12:00:00Z':value);return new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:value.length===10?'UTC':timezone}).format(date);}
export function buildEmail(row,event) {
 const name=String(row.employee_name??'').trim(),recipient=String(row.recipient_name??'').trim();
 if(!name||!recipient)throw Error('Gift giver and receiver are required.');
 const deadline=dateLabel(event.gift_submission_deadline,event.timezone),reveal=dateLabel(event.event_date,event.timezone),budget=event.gift_budget||'the agreed budget';
 const text='Hi '+name+',\n\nYou are officially a Secret Santa!\n\nYour gift receiver (Secret Santa child) is: '+recipient+'\n\nPlease keep this name a secret and choose a thoughtful gift within '+budget+'. Wrap your gift and label it with your receiver’s name. Submit it to HR on or before '+deadline+'.\n\nWe will celebrate together on '+reveal+'. The reveal will be organized separately.\n\nMerry Christmas and happy gifting!\n3DM Secret Santa';
 const html='<!doctype html><html><body style="margin:0;background:#f6f2ec;color:#292b27;font-family:Arial,sans-serif"><div style="max-width:580px;margin:auto;padding:32px"><div style="background:#fff;border:1px solid #e3ddd1;padding:30px;border-radius:12px"><p style="color:#922d35;letter-spacing:2px;font-size:12px;font-weight:bold">3DM • SECRET SANTA 2026</p><h1 style="font-family:Georgia,serif;color:#245447">You’re a Secret Santa!</h1><p>Hi '+esc(name)+',</p><p>Your gift receiver is</p><div style="padding:20px;background:#edf3ec;border-radius:8px;text-align:center;color:#245447;font-size:26px;font-weight:bold">'+esc(recipient)+'</div><p>Please keep their name a secret.</p><p><strong>Gift budget:</strong> '+esc(budget)+'<br><strong>Submit to HR by:</strong> '+esc(deadline)+'<br><strong>Celebration:</strong> '+esc(reveal)+'</p><p>Wrap your gift and label it with your receiver’s name. The reveal will be organized separately.</p><p>Merry Christmas and happy gifting!<br>3DM Secret Santa</p></div></div></body></html>';
 return {subject:'Your 3DM Secret Santa gift receiver 🎄',text,html};
}
export function classifyResend(status,body) {
 if(status>=200&&status<300&&typeof body?.id==='string'&&body.id)return {status:'sent',message:body.id,error:null};
 if([400,401,403,404,422,429].includes(status))return {status:'failed',message:null,error:'Resend rejected request (HTTP '+status+').'};
 return {status:'uncertain',message:null,error:'Resend outcome not confirmed (HTTP '+status+'); reconcile before retry.'};
}
export async function verifyWebhook(raw,headers,secret,now=Date.now()) {
 const id=headers.get('svix-id'), ts=headers.get('svix-timestamp'), sig=headers.get('svix-signature');
 if(!id||!ts||!sig||!/^\d+$/.test(ts)||Math.abs(now/1000-Number(ts))>300||!secret?.startsWith('whsec_'))return false;
 try {const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(secret.slice(6)),c=>c.charCodeAt(0)),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const message=new TextEncoder().encode(id+'.'+ts+'.'+raw);
 for(const pair of sig.split(/\s+/)){const [version,signature]=pair.split(',');if(version==='v1'&&signature&&await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),message))return true;} }catch{} return false;
}
export function checkZip(bytes) {
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength); let e=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(v.getUint32(p,true)===0x06054b50&&p+22+v.getUint16(p+20,true)===bytes.length){e=p;break;}
 if(e<0)throw Error('Invalid XLSX archive.');
 const count=v.getUint16(e+10,true), size=v.getUint32(e+12,true), start=v.getUint32(e+16,true);
 if(v.getUint16(e+4,true)!==0||v.getUint16(e+6,true)!==0||count>500||start+size!==e)throw Error('Unsupported or oversized XLSX archive.');
 let p=start,total=0;
 for(let i=0;i<count;i++){if(p+46>e||v.getUint32(p,true)!==0x02014b50)throw Error('Invalid XLSX archive.'); const flags=v.getUint16(p+8,true); if(flags&1)throw Error('Encrypted spreadsheet not supported.');total+=v.getUint32(p+24,true);if(total>20*1024*1024)throw Error('Expanded workbook too large.');p+=46+v.getUint16(p+28,true)+v.getUint16(p+30,true)+v.getUint16(p+32,true);}
 if(p!==e)throw Error('Invalid XLSX archive.');
}
