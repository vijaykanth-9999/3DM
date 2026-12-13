// Build static brand assets from the vendored, publicly released 3DM logo.
// No third-party request, employee data, tracking identifier or credentials.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=new URL('../assets/brand/3dm-logo-original.jpg',import.meta.url);
const dir=new URL('../public/brand/',import.meta.url);
const file=name=>new URL(name,dir);
await mkdir(dir,{recursive:true});
const bytes=await readFile(source);
function dimensions(b){
 if(b[0]!==255||b[1]!==216)throw Error('Expected JPEG');
 for(let i=2;i+9<b.length;){if(b[i++]!==255)break;let m=b[i++];while(m===255)m=b[i++];if(m===217||m===218)break;const l=b.readUInt16BE(i);if(l<2||i+l>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m))return {w:b.readUInt16BE(i+5),h:b.readUInt16BE(i+3)};i+=l;}
 throw Error('JPEG dimensions unavailable');
}
const d=dimensions(bytes);
if(d.w!==1280||d.h!==1280)throw Error('Unexpected source artwork dimensions');
const x=45,y=408,w=1200,h=595;
const data='data:image/jpeg;base64,'+bytes.toString('base64');
const image='<image x="0" y="0" width="'+d.w+'" height="'+d.h+'" href="'+data+'"/>';
await writeFile(file('3dm-logo.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x,y,w,h].join(' ')+'"><title>3DM Just Digital</title>'+image+'</svg>\n');
await writeFile(file('3dm-icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><title>3DM</title><rect width="256" height="256" rx="28" fill="#f7f5ef"/><svg x="50" y="8" width="156" height="240" viewBox="72 438 335 540">'+image+'</svg></svg>\n');
const out=file('3dm-logo-email.jpg');
const args=[fileURLToPath(source),'-crop',w+'x'+h+'+'+x+'+'+y,'+repage','-resize','480x240>','-strip','-quality','94',fileURLToPath(out)];
let ok=false;
for(const bin of ['magick','convert']){
 const r=spawnSync(bin,args,{timeout:5000,stdio:'ignore'});if(r.status===0){ok=true;break;}
}
if(!ok){
 const r=spawnSync('python3',['-c','from PIL import Image; import sys; a=Image.open(sys.argv[1]).convert("RGB").crop((45,408,1245,1003)); a.thumbnail((480,240)); a.save(sys.argv[2],"JPEG",quality=94)',fileURLToPath(source),fileURLToPath(out)],{timeout:5000,stdio:'ignore'});ok=r.status===0;
}
if(!ok)await writeFile(out,bytes);
const email=dimensions(await readFile(out));
await writeFile(file('source.json'),JSON.stringify({source:'3DM company-supplied IssueWire logo, 2021',sourceUrl:'https://www.issuewire.com/2-young-entrepreneurs-taking-full-charge-of-hyderabads-digital-space-1701460340717749',websiteReference:'https://3dm.agency/',emailAsset:'/brand/3dm-logo-email.jpg',dimensions:email,cropped:ok},null,2)+'\n');
console.log('PASS 3DM brand assets generated locally: '+email.w+'x'+email.h+' email logo; no external requests');
