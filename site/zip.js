// Shared UTF-8, uncompressed ZIP writer for the city and UAV packages.
(()=>{
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});
function zip(files){const enc=new TextEncoder(),out=[],dir=[];let at=0;const d=new Date(),dt=(d.getFullYear()-1980<<25|d.getMonth()+1<<21|d.getDate()<<16|d.getHours()<<11|d.getMinutes()<<5)>>>0;
 for(const[n,s]of files){const name=enc.encode(n),b=enc.encode(s);let c=~0;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^c>>>8;c=~c>>>0;
  const h=(sig,len,f)=>{const v=new DataView(new ArrayBuffer(len));v.setUint32(0,sig,true);f(v);return new Uint8Array(v.buffer)};
  const common=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,2048,true);v.setUint32(o+6,dt,true);v.setUint32(o+10,c,true);v.setUint32(o+14,b.length,true);v.setUint32(o+18,b.length,true);v.setUint16(o+22,name.length,true)};
  out.push(h(0x04034b50,30,v=>common(v,4)),name,b);const pos=at;dir.push(h(0x02014b50,46,v=>{v.setUint16(4,20,true);common(v,6);v.setUint32(42,pos,true)}),name);at+=30+name.length+b.length}
 const size=dir.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,at,true);return new Blob([...out,...dir,e.buffer],{type:"application/zip"})}
window.dtZip=zip;
})();
