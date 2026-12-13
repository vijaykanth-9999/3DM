export const HEADERS=['Employee Name','Employee Email','Character Name','Character Clue'];
export function validateRows(input,existing=[],organizer='') {
 if(!Array.isArray(input)||input.length<1||input.length>250)throw Error('Provide 1–250 people.');
 if(existing.length+input.length>250)throw Error('Maximum 250 people.');
 const emails=new Set(existing.map(x=>x.email.trim().toLowerCase())),chars=new Set(existing.map(x=>String(x.character_name||'').trim().toLowerCase()));
 return input.map((raw,i)=>{
  const str=x=>typeof x==='string'?x:'';
  const row={employee_name:str(raw?.employee_name).trim(),email:str(raw?.email).trim().toLowerCase(),character_name:str(raw?.character_name).trim(),character_clue:str(raw?.character_clue)};
  const errors=[];
  if(!row.employee_name||row.employee_name.length>150)errors.push('Name required (max 150).');
  if(!isEmailAddress(row.email)||row.email.length>254)errors.push('Invalid email.');
  if(row.email===organizer.trim().toLowerCase())errors.push('Organizer login account cannot participate.');
  if(emails.has(row.email))errors.push('Duplicate email.');emails.add(row.email);
  if(!row.character_name||row.character_name.length>150)errors.push('Character name required (max 150).');
  if(chars.has(row.character_name.toLowerCase()))errors.push('Duplicate character.');chars.add(row.character_name.toLowerCase());
  if(!row.character_clue.trim()||row.character_clue.length>4000)errors.push('Character clue required (max 4000).');
  if(row.character_clue==='Classic Secret Santa'&&row.character_name.startsWith('Person '))errors.push('Replace the placeholder with a real mystery character and clue.');
  return {...row,row:i+2,errors};
 });
}
export function rowsFromMatrix(matrix) {
 if(!Array.isArray(matrix)||matrix.length<2)throw Error('Spreadsheet has no records.');
 const headers=matrix[0].map(x=>String(x??'').replace(/^\uFEFF/,'').trim().toLowerCase());
 const aliases=[['employee name','name','participant name','full name'],['employee email','email','email address','work email'],['character name','character','movie character','secret name'],['character clue','character clues','clue','clues','description','character description']];
 const matches=aliases.map(a=>headers.map((h,i)=>a.includes(h)?i:-1).filter(i=>i>=0));
 if(matches.some(m=>m.length!==1))throw Error('Required columns: Name, Email, Character Name, Character Clue (one of each).');
 return matrix.slice(1).filter(r=>r.some(x=>String(x??'').trim()!=='')).map(r=>Object.fromEntries(['employee_name','email','character_name','character_clue'].map((k,i)=>[k,typeof r[matches[i][0]]==='string'?r[matches[i][0]]:''])));
}
export function isEmailAddress(s){
 return typeof s==='string'&&s.length<=254&&/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s)&&!s.split('@')[0].startsWith('.')&&!s.split('@')[0].endsWith('.')&&!s.split('@')[0].includes('..');
}
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function dateLabel(value,timezone='Asia/Kolkata') {const date=new Date(value.length===10?value+'T12:00:00Z':value);return new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:value.length===10?'UTC':timezone}).format(date);}
export function buildEmail(row,event) {
 const name=String(row.employee_name??'').trim(),character=String(row.character_name??'').trim(),clue=String(row.character_clue??'');
 if(!name||!character||!clue.trim()||(character.startsWith('Person ')&&clue==='Classic Secret Santa'))throw Error('A mystery character and clue are required before sending.');
 const deadline=dateLabel(event.gift_submission_deadline,event.timezone),reveal=dateLabel(event.event_date,event.timezone),budget=event.gift_budget||'₹500 onwards (minimum ₹500)';
 const rules=[
 ['01','CRACK THE CODE','Decode the clues and character description to guess which 3DM colleague is hiding behind your assigned character.'],
 ['02','AI ALERT','Your clues and movie character descriptions are AI-generated purely for fun. They may or may not match the person’s actual personality. Don’t take them too seriously!'],
 ['03','TOP SECRET','Keep your secret name and assignment under wraps. No spoilers, no hints, no accidental reveals!'],
 ['04','GIFT LIKE A PRO','Choose only thoughtful, innovative and creative gifts. Gift budget: '+budget+'. Let’s go beyond the usual mugs, pens and Bella Vita perfumes.'],
 ['05','MISSION DEADLINE','Submit your beautifully wrapped gift to the HR team on or before '+deadline+'.'],
 ['06','IDENTIFY YOUR CHARACTER','Clearly write only the assigned character name on your wrapped gift. Do not write or reveal the real person’s name.'],
 ['07','THE BIG REVEAL','All identities will be revealed on '+reveal+' during our Christmas celebration.']
 ];
 const intro='Christmas bells are ringing! The excitement is building, and this year Secret Santa has a twist. Welcome to MYSTERY SANTA 2026 — no direct names, no easy guesses, just mystery characters, quirky clues and Christmas madness.';
 const text='CLASSIFIED • FOR YOUR EYES ONLY\n3DM MYSTERY SANTA 2026\n\nHey '+name+'! 🎄\n\n'+intro+'\n\nYOUR ASSIGNED CHARACTER\n'+character+'\n\nYOUR MYSTERY CLUES\n'+clue+'\n\nYOUR SECRET MISSION\n'+rules.map(r=>r[0]+'. '+r[1]+'\n'+r[2]).join('\n\n')+'\n\nThe mystery is in your hands. Happy gifting!\nTeam 3DM Mystery Santa';
 const ruleRows=rules.map(r=>'<tr><td valign="top" width="42" style="padding:14px 8px 14px 0;border-bottom:1px solid #3b4137;color:#ddbc77;font-weight:bold;font-family:Georgia,serif;font-size:20px">'+r[0]+'</td><td style="padding:14px 0;border-bottom:1px solid #3b4137"><div style="font-size:11px;letter-spacing:2px;color:#ddbc77;font-weight:bold">'+esc(r[1])+'</div><div style="color:#f2e9d9;font-size:15px;line-height:1.65;margin-top:6px">'+esc(r[2])+'</div></td></tr>').join('');
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background-color:#101713;color:#f2e9d9;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#101713"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background-color:#1b241d;border:1px solid #80663d;border-radius:12px;overflow:hidden"><tr><td align="center" style="padding:32px 24px 28px;background-color:#451d29;border-bottom:2px solid #cba65d"><table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 19px"><tr><td align="center" style="padding:7px 10px;background-color:#f7f5ef;border:1px solid #e2d8c0;border-radius:6px"><img src="https://threedm-secret-santa-2026.onrender.com/brand/3dm-logo-email.jpg" alt="3DM — Just Digital" width="156" style="display:block;width:156px;max-width:100%;height:auto;border:0;font-family:Arial,sans-serif;color:#00578b;font-weight:bold;font-size:16px;text-align:center"/></td></tr></table><div style="color:#f5d58c;font-size:12px;letter-spacing:4px;font-weight:bold">✦ &nbsp; 3DM / CHRISTMAS 2026 &nbsp; ✦</div><div style="font-family:Georgia,serif;font-weight:bold;color:#fff0cf;font-size:38px;line-height:1.05;margin:18px 0 12px">Mystery<br>Santa</div><div style="display:inline-block;border:1px solid #d8b574;padding:7px 14px;color:#f5d58c;font-size:10px;letter-spacing:2px">CLASSIFIED • FOR YOUR EYES ONLY</div></td></tr><tr><td style="padding:28px 25px 18px"><div style="font-family:Georgia,serif;font-size:24px;color:#f5d58c">Hey '+esc(name)+'! 🎄</div><p style="font-size:15px;line-height:1.7;color:#f2e9d9">'+esc(intro)+'</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#121a15;border:1px solid #cba65d;margin:24px 0 20px"><tr><td style="padding:22px 20px"><div style="font-size:10px;letter-spacing:3px;color:#d8b574;font-weight:bold">CASE FILE / 01 · ASSIGNED CHARACTER</div><div style="font-size:31px;line-height:1.15;color:#fff0cc;font-family:Georgia,serif;margin:12px 0 18px;overflow-wrap:anywhere">'+esc(character)+'</div><div style="height:1px;background:#77603b;margin-bottom:18px"></div><div style="font-size:10px;letter-spacing:3px;color:#d8b574;font-weight:bold">CASE FILE / 02 · YOUR MYSTERY CLUES</div><div style="font-size:16px;line-height:1.75;color:#f2e9d9;margin-top:12px;overflow-wrap:anywhere">'+esc(clue).replace(/\r\n|\r|\n/g,'<br>')+'</div></td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#2c3528;border:1px solid #826b46"><tr><td align="center" style="padding:16px 8px;border-right:1px solid #826b46"><div style="color:#ddbc77;font-size:10px;letter-spacing:1.5px">GIFT BUDGET</div><div style="font-weight:bold;font-size:15px;color:#fff1d5;margin-top:7px">'+esc(budget)+'</div></td><td align="center" style="padding:16px 8px"><div style="color:#ddbc77;font-size:10px;letter-spacing:1.5px">DEADLINE</div><div style="font-weight:bold;font-size:15px;color:#fff1d5;margin-top:7px">'+esc(deadline)+'</div></td></tr></table><div style="color:#f5d58c;font-family:Georgia,serif;font-size:25px;margin-top:30px">Your secret mission</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0">'+ruleRows+'</table><div style="margin-top:28px;text-align:center;font-family:Georgia,serif;font-size:21px;line-height:1.5;color:#f5d58c">The mystery is in your hands.<br>Happy gifting!</div><p style="text-align:center;color:#e0d3b8;font-size:12px;letter-spacing:2px;margin:22px 0">TEAM 3DM MYSTERY SANTA</p></td></tr><tr><td align="center" style="background-color:#451d29;border-top:1px solid #cba65d;color:#f1d6a1;padding:18px;font-size:11px;letter-spacing:1.5px">✦ &nbsp; NO SPOILERS. HAPPY GIFTING. &nbsp; ✦</td></tr></table></td></tr></table></body></html>';
 return {subject:'CLASSIFIED: Your Mystery Santa 2026 Mission',text,html};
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

export const GMAIL_SENDER='3dmsecretsanta@gmail.com';
export const GMAIL_DISPLAY_NAME='3DM Mystery Santa';
export const GMAIL_SEND_SCOPE='https://www.googleapis.com/auth/gmail.send';
export const GMAIL_EMAIL_SCOPE='https://www.googleapis.com/auth/userinfo.email';
function base64(s){const bytes=new TextEncoder().encode(s);let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(bin);}
export function buildGmailRaw(to,email,boundary='mystery-'+crypto.randomUUID()){
 if(!isEmailAddress(to))throw Error('Invalid single recipient address.');
 if(!/^mystery-[A-Za-z0-9-]+$/.test(boundary))throw Error('Invalid MIME boundary.');
 if(typeof email.subject!=='string'||email.subject.length>180||/[\r\n]/.test(email.subject))throw Error('Invalid email subject.');
 const chunks=[];let chunk='';for(const c of email.subject){if(new TextEncoder().encode(chunk+c).length>42){chunks.push(chunk);chunk='';}chunk+=c;}if(chunk)chunks.push(chunk);
 const subject=chunks.map(c=>'=?UTF-8?B?'+base64(c)+'?=').join('\r\n ');
 const fold=s=>base64(s).match(/.{1,76}/g)?.join('\r\n')||'';
 const raw=['From: '+GMAIL_DISPLAY_NAME+' <'+GMAIL_SENDER+'>','To: <'+to+'>','Subject: '+subject,'MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="'+boundary+'"','','--'+boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',fold(email.text),'--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',fold(email.html),'--'+boundary+'--',''].join('\r\n');
 return base64(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export async function gmailAccessToken(config,fetcher=fetch){
 if(!config.client_id||!config.client_secret||!config.refresh_token)throw Error('Dedicated Gmail OAuth credentials are not configured.');
 let r;
 try{r=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.client_id,client_secret:config.client_secret,refresh_token:config.refresh_token,grant_type:'refresh_token'}),signal:AbortSignal.timeout(12000)});}catch{throw Error('Could not contact Google for email authorization.');}
 if(!r.ok)throw Error('Gmail authorization failed. Reauthorize the dedicated mailbox.');
 const token=await r.json();if(typeof token.access_token!=='string'||!token.access_token)throw Error('Google did not return an access token.');
 const scopes=String(token.scope||'').split(/\s+/);
 if(!scopes.includes(GMAIL_SEND_SCOPE))throw Error('Gmail send permission is missing. Reauthorize.');
 try{r=await fetcher('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(12000)});}catch{throw Error('Could not verify the Gmail sender.');}
 if(!r.ok)throw Error('Could not verify the Gmail sender. Authorize email identity scope.');
 const profile=await r.json();
 if(profile.email_verified!==true||String(profile.email||'').toLowerCase()!==GMAIL_SENDER)throw Error('Wrong Google account. Authorize only '+GMAIL_SENDER+'.');
 return token.access_token;
}
export async function sendGmail(to,email,accessToken,fetcher=fetch){
 const raw=buildGmailRaw(to,email);
 try{
 const r=await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify({raw}),signal:AbortSignal.timeout(15000)});
 let body={};try{body=await r.json()}catch{}
 if(r.ok&&typeof body.id==='string'&&body.id)return {status:'sent',message:body.id,error:null};
 if([400,401,403,404,422,429].includes(r.status))return {status:'failed',message:null,error:'Gmail rejected the request (HTTP '+r.status+').'};
 return {status:'uncertain',message:null,error:'Gmail outcome unconfirmed. Check the dedicated Sent folder before retrying.'};
 }catch{return {status:'uncertain',message:null,error:'Network outcome uncertain. Check the dedicated Gmail Sent folder before retrying.'};}
}

// Organizer-approved testing uses a fixed recipient and entirely fictional data.
export const ORGANIZER_TEST_RECIPIENT='vijaykanth2023@gmail.com';
export function organizerTestAllowed(email,approved,disabled){return approved===true&&disabled!=='true'&&typeof email==='string'&&email.trim().toLowerCase()===ORGANIZER_TEST_RECIPIENT;}
export function buildSampleEmail(event){return buildEmail({employee_name:'Sample Agent',character_name:'Sherlock Holmes',character_clue:'Always curious, spots details others miss, and treats every mystery like a puzzle. Calm under pressure, with a sharp eye for the unexpected.'},event);}
