// Shared UTF-8, uncompressed ZIP writer and file saving for the city and UAV packages.
(()=>{
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});
function zip(files){const enc=new TextEncoder(),out=[],dir=[];let at=0;const d=new Date(),dt=(d.getFullYear()-1980<<25|d.getMonth()+1<<21|d.getDate()<<16|d.getHours()<<11|d.getMinutes()<<5)>>>0;
 for(const[n,s]of files){const name=enc.encode(n),b=enc.encode(s);let c=~0;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^c>>>8;c=~c>>>0;
  const h=(sig,len,f)=>{const v=new DataView(new ArrayBuffer(len));v.setUint32(0,sig,true);f(v);return new Uint8Array(v.buffer)};
  const common=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,2048,true);v.setUint32(o+6,dt,true);v.setUint32(o+10,c,true);v.setUint32(o+14,b.length,true);v.setUint32(o+18,b.length,true);v.setUint16(o+22,name.length,true)};
  out.push(h(0x04034b50,30,v=>common(v,4)),name,b);const pos=at;dir.push(h(0x02014b50,46,v=>{v.setUint16(4,20,true);common(v,6);v.setUint32(42,pos,true)}),name);at+=30+name.length+b.length}
 const size=dir.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,at,true);return new Blob([...out,...dir,e.buffer],{type:"application/zip"})}
window.dtZip=zip;

// Saving a file. Inside a Claude artifact the page may not download on its own:
// the file goes through the platform, which asks the viewer to confirm.
// Anywhere else (GitHub Pages, a local copy) a normal browser download is used.
const OK=/\.(txt|json|md|csv|zip|png|jpg|jpeg|webp|gif|svg|pdf|html|xlsx|docx)$/i;
let host=null;
// the platform object can appear after this script runs, so it is looked up at each save
function platform(){
 if(host)return host;
 const c=window.claude;
 if(!c||typeof c.use!='function')return null;
 host=Promise.race([Promise.resolve(c.use('downloads')).catch(()=>null),new Promise(r=>setTimeout(()=>r(null),8000))]);
 return host}
async function save(name,data){
 const blob=data instanceof Blob?data:new Blob([data]);
 const h=platform(),d=h&&await h;
 if(d){const fn=OK.test(name)?name:name+'.txt';
  try{await d.save({filename:fn,data:blob});return fn}
  catch(e){const c=e&&e.code;
   if(c=='declined')throw Error('Download cancelled.');
   if(c=='rate_limited')throw Error('Another download is waiting for your answer. Try again in a moment.');
   throw Error('This view cannot save files ('+(c||'unknown')+'). Open the page in its own tab.')}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 return name+(window.top!==window?' (if nothing downloads, open the page in its own tab)':'')}
window.dtSave=save;
// show script errors on the page, so a problem can be reported instead of silently breaking a button
if(typeof addEventListener=='function'){addEventListener('error',e=>{const t=document.getElementById('toast');if(!t||!e.message)return;t.textContent='Error: '+e.message;t.hidden=false;setTimeout(()=>t.hidden=true,8000)});
addEventListener('unhandledrejection',e=>{const t=document.getElementById('toast'),m=e.reason&&(e.reason.message||String(e.reason));if(!t||!m)return;t.textContent='Error: '+m;t.hidden=false;setTimeout(()=>t.hidden=true,8000)})}
})();
