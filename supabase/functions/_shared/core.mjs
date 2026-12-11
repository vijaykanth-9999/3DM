export const HEADERS=['Employee Name','Employee Email','Character Name','Character Clue'];
export function validateRows(input, existing=[], organizer='') {
 if(!Array.isArray(input)||input.length<1||input.length>250) throw Error('Provide 1–250 rows.');
 const emails=new Set(existing.map(x=>x.email.trim().toLowerCase())), chars=new Set(existing.map(x=>x.character_name.trim().toLowerCase()));
 return input.map((raw,i)=>{
  const str=(x)=>typeof x==='string'?x:'';
  const row={employee_name:str(raw?.employee_name).trim(),email:str(raw?.email).trim().toLowerCase(),character_name:str(raw?.character_name).trim(),character_clue:str(raw?.character_clue)};
  const errors=[]; if(!row.employee_name||row.employee_name.length>150)errors.push('Employee name required (max 150).');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)||row.email.length>254)errors.push('Invalid email.');
  if(row.email===organizer.toLowerCase())errors.push('Organizer cannot participate.');
  if(emails.has(row.email))errors.push('Duplicate email.'); emails.add(row.email);
  if(!row.character_name||row.character_name.length>150)errors.push('Character name required (max 150).');
  const k=row.character_name.toLowerCase(); if(chars.has(k))errors.push('Duplicate character.'); chars.add(k);
  if(!row.character_clue.trim()||row.character_clue.length>4000)errors.push('Clue required (max 4000).');
  return {...row,row:i+2,errors};
 });
}
export function rowsFromMatrix(matrix) {
 if(!Array.isArray(matrix)||matrix.length<2)throw Error('Spreadsheet has no records.');
 const headers=matrix[0].map(x=>String(x??'').replace(/^\uFEFF/,'').trim().toLowerCase());
 const indexes=HEADERS.map(x=>headers.indexOf(x.toLowerCase()));
 if(indexes.some(i=>i<0)||new Set(headers.filter(Boolean)).size!==headers.filter(Boolean).length)throw Error('Required unique headers: '+HEADERS.join(' | '));
 return matrix.slice(1).filter(r=>r.some(x=>String(x??'').trim()!=='')).map(r=>Object.fromEntries(['employee_name','email','character_name','character_clue'].map((k,i)=>[k,typeof r[indexes[i]]==='string'?r[indexes[i]]:''])));
}
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function dateLabel(value,timezone='Asia/Kolkata') {const date=new Date(value.length===10?value+'T12:00:00Z':value);return new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:value.length===10?'UTC':timezone}).format(date);}
export function buildEmail(row,event) {
 const deadline=dateLabel(event.gift_submission_deadline,event.timezone), reveal=dateLabel(event.event_date,event.timezone), budget=event.gift_budget||'the agreed budget';
 const text='Hello '+row.employee_name+',\n\nYour Secret Santa mission starts now!\n\nSomeone at 3DM is hiding behind a fictional character. Your job is to decode the clues and discover which colleague it represents.\n\nYOUR ASSIGNED CHARACTER:\n'+row.character_name+'\n\nYOUR MYSTERY CLUES:\n'+row.character_clue+'\n\nYOUR SECRET MISSION:\n1. Guess which 3DM colleague this character represents.\n2. Keep your assignment a secret.\n3. Choose a thoughtful and innovative gift: '+budget+'.\n4. Wrap your gift and write ONLY your assigned character name on it.\n5. Submit your wrapped gift to HR on or before '+deadline+'.\n\nTHE GRAND REVEAL:\nAll Secret Santa identities will be revealed during our Christmas celebration on '+reveal+'.\n\nThe clues and characters are AI-generated for entertainment and do not necessarily reflect anyone\'s personality.\nNo spoilers. No early reveals. Let the mystery continue!\n\nHappy Secret Santa!\nTeam 3DM';
 const html='<!doctype html><html><body style="margin:0;background:#151512;color:#f8f0de;font-family:Arial,sans-serif"><div style="max-width:600px;margin:auto;padding:35px"><p style="color:#d8b674;letter-spacing:3px">3DM • SECRET SANTA</p><h1 style="font-family:Georgia,serif;color:#e8c58c">Your mystery begins.</h1><div style="border:1px solid #8c7043;padding:24px;white-space:pre-wrap;line-height:1.65">'+esc(text)+'</div></div></body></html>';
 return {subject:'🎅 Your 3DM Secret Santa Mystery Begins!',text,html};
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
