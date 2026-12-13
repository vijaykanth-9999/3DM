// Retrieve ONLY public company brand assets at build time. No employee data or credentials.
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const dir=new URL('../public/brand/',import.meta.url);
const file=name=>new URL(name,dir);
const original='https://s3-us-west-2.amazonaws.com/issuewireassets/primg/55048/sharath-navneeth.jpeg';
const site='https://3dm.agency/';
const allowed=u=>['https://3dm.agency','https://www.3dm.agency'].includes(new URL(u).origin);
async function get(url,max,origins){
 const r=await fetch(url,{signal:AbortSignal.timeout(6500),headers:{'User-Agent':'Mozilla/5.0 3DM-Mystery-Santa-Brand/1.0','Accept':'*/*'}});
 if(!r.ok||!origins(new URL(r.url).origin))throw Error('Source unavailable');
 if(Number(r.headers.get('content-length')||0)>max)throw Error('Asset too large');
 const reader=r.body.getReader(),parts=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max)throw Error('Asset too large');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(parts);
}
function raster(b){
 if(b.length>24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {mime:'image/png',w:b.readUInt32BE(16),h:b.readUInt32BE(20)};
 if(b[0]!==255||b[1]!==216)throw Error('Not an approved raster image');
 for(let i=2;i+9<b.length;){if(b[i++]!==255)break;let m=b[i++];while(m===255)m=b[i++];if(m===217||m===218)break;const l=b.readUInt16BE(i);if(l<2||i+l>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m))return {mime:'image/jpeg',w:b.readUInt16BE(i+5),h:b.readUInt16BE(i+3)};i+=l;}
 throw Error('JPEG dimensions unavailable');
}
function verify(b){const d=raster(b);if(d.w<30||d.h<12||d.w>4096||d.h>4096)throw Error('Unsupported logo size');return d;}
async function writeLogo(bytes,source){
 const d=verify(bytes);let x=0,y=0,w=d.w,h=d.h;
 const press=source===original;
 if(press&&d.w===512&&d.h===512){x=18;y=163;w=480;h=238;}
 const data='data:'+d.mime+';base64,'+bytes.toString('base64');
 const svg=(vx,vy,vw,vh)=>'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="'+[vx,vy,vw,vh].join(' ')+'"><title>3DM Just Digital</title><image x="0" y="0" width="'+d.w+'" height="'+d.h+'" href="'+data+'" xlink:href="'+data+'"/></svg>\n';
 await writeFile(file('3dm-logo.svg'),svg(x,y,w,h));
 await writeFile(file('3dm-icon.svg'),press&&d.w===512&&d.h===512?svg(9,173,212,212):svg(x,y,w,h));
 // Prefer a cropped raster for broad email-client support. Use the original if conversion is unavailable.
 const tmp=file('source-logo.'+(d.mime==='image/png'?'png':'jpg'));
 await writeFile(tmp,bytes);
 const out=file('3dm-logo-email.jpg');
 const path=u=>decodeURIComponent(u.pathname);
 const convertArgs=[path(tmp),'-crop',w+'x'+h+'+'+x+'+'+y,'+repage','-background','#f7f5ef','-alpha','remove','-alpha','off','-resize','480x240>','-strip','-quality','92',path(out)];
 let ok=false;
 for(const bin of ['magick','convert']){
  const r=spawnSync(bin,convertArgs,{timeout:5000,stdio:'ignore'});if(r.status===0){ok=true;break;}
 }
 if(!ok){
  const py=spawnSync('python3',['-c','from PIL import Image; import sys; a=Image.open(sys.argv[1]).convert("RGBA"); a=a.crop(tuple(map(int,sys.argv[3:7]))); base=Image.new("RGBA",a.size,"#f7f5ef"); base.alpha_composite(a); base=base.convert("RGB"); base.thumbnail((480,240)); base.save(sys.argv[2],"JPEG",quality=92)',path(tmp),path(out),String(x),String(y),String(x+w),String(y+h)],{timeout:5000,stdio:'ignore'});ok=py.status===0;
 }
 if(!ok&&d.mime==='image/jpeg'){await writeFile(out,bytes);ok=true;}
 if(!ok){
  // A real PNG remains usable even if the optional converter is unavailable.
  await writeFile(file('3dm-logo-email.png'),bytes);
 }
 const emailName=ok?'3dm-logo-email.jpg':'3dm-logo-email.png';
 const emailBytes=await readFile(file(emailName));verify(emailBytes);
 const manifest={source,website:source!==original,emailAsset:'/brand/'+emailName,dimensions:verify(emailBytes)};
 await writeFile(file('source.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('BRAND_ASSET_READY '+JSON.stringify(manifest));
 // Export only the public logo bytes as small build-log chunks so the final asset can be vendored
 // without relying on repeated requests to a third-party source.
 for(const name of ['3dm-logo.svg','3dm-icon.svg',emailName]){
  const b=(await readFile(file(name))).toString('base64');
  for(let i=0;i<b.length;i+=1800)console.log('BRAND_BLOB '+name+' '+(i/1800)+' '+b.slice(i,i+1800));
  console.log('BRAND_BLOB_END '+name+' '+Math.ceil(b.length/1800));
 }
}
await mkdir(dir,{recursive:true});
try{
 const page=(await get(site,1500000,origin=>allowed(origin))).toString('utf8');
 // Accept only logo-specific, first-party raster file names that actually occur in the site's markup.
 const urls=[];
 const images=page.match(/<img\b[^>]{0,3000}>/gi)||[];
 for(const tag of images){
  for(const a of tag.matchAll(/\b(?:src|data-src|data-lazy-src)\s*=\s*["']([^"']+)["']/gi)){
   try{const u=new URL(a[1],site);if(!allowed(u.href))continue;
    if(/^(?:3dm(?:[-_ ]?logo)?|logo(?:[-_ ]?(?:3dm|blue|color|colour|main|header))?|(?:brand|header|main|site)[-_ ]?logo)\.(?:png|jpe?g)$/i.test(decodeURIComponent(u.pathname.split('/').pop())))urls.push(u.href);
   }catch{}
  }
 }
 for(const u of [...new Set(urls)].slice(0,3)){try{const bytes=await get(u,350000,origin=>allowed(origin));await writeLogo(bytes,u);process.exit(0);}catch{}}
 console.log('BRAND_SITE_REFERENCE: no verified raster lockup found in site markup');
}catch{console.log('BRAND_SITE_REFERENCE: agency page could not be retrieved in this build');}
try{
 const bytes=await get(original,350000,origin=>origin==='https://s3-us-west-2.amazonaws.com');
 await writeLogo(bytes,original);
}catch{
 // Keep the app working without an external network dependency. This is a text lockup, not a recreated official logo.
 const fallback='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 105"><title>3DM Just Digital</title><rect width="260" height="105" rx="7" fill="#f7f5ef"/><rect x="15" y="18" width="8" height="57" rx="4" fill="#ffc20a"/><text x="36" y="64" font-family="Arial,sans-serif" font-size="65" font-weight="700" fill="#00578b">3DM</text><text x="37" y="87" font-family="Arial,sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#00578b">JUST DIGITAL.</text></svg>\n';
 await writeFile(file('3dm-logo.svg'),fallback);await writeFile(file('3dm-icon.svg'),fallback);
 console.log('BRAND_ASSET_FALLBACK: public source unavailable; text-only brand lockup');
}
