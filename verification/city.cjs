const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path'), dest=path.resolve(process.argv[2]);
const read=p=>fs.readFileSync(path.resolve(__dirname,'../site',p),'utf8');
const write=(file,data)=>fs.writeFileSync(path.join(dest,file),data);
const app=read('app.js');
function pick(a,b){
  const i=app.indexOf(a),j=app.indexOf(b,i+1);
  assert(i>-1&&j>i,a+' thru '+b);return app.slice(i,j)
}
const elements={};
for(const [full,id] of read('index.html').matchAll(/<input [^>]*id="(g-[^"]+)"[^>]*>/g)){
 elements[id]={value:full.match(/value="([^"]*)"/)?.[1]??'',checked:full.includes(' checked')}
}
const get=id=>elements[id]??={};
const ctx={window:{},TextEncoder,Blob,console,$:get,fetch:async(f)=>({ok:true,text:async()=>read(f)}),st:{}, G0:{},all:()=>[],lamp:{position:{set(){}}},mast:{scale:{},position:{set(){}}},drawBS(){},route(){},M:{},press(){},rows(){},matRows(){},showMat(){}};
vm.createContext(ctx);
const parts=[
 pick('const CITY={','const LOOK='),
 read('zip.js')+';const zip=window.dtZip;',
 pick('// ITU-R P.2040','function matRows('),
 pick('const gi=k','// the table of receiver points'),
 pick('function readPoints(','$(\'gimp\').onchange='),
 pick('function config()','function placeBS('),
 pick('const scenario=async',"$('gdl').onclick="),
 'globalThis.actions={scenario,readPoints,config,gen,CITY,matNow};'
];
vm.runInContext(parts.join('\n'),ctx);
async function trial(city,mode,uav,bs,custom=null,suffix=''){
 const m=JSON.parse(read('data/'+city+'/meta.json'));
 const stations=Object.values(m.sites);
 const xyz=custom??(city==='etoile'?[[146,-52,70],[154,-52,70]]:[[0,0,70],[8,0,70]]);
 ctx.st={view:'generate',city,guse:mode==='points'?1:0,gtype:+uav};
 ctx.G0={city,wp:xyz.map(t=>[t[0],t[1],uav?t[2]:1.5]),bs:Array.from({length:bs},(_,idx)=>idx<stations.length?[...stations[idx],44]:[100+idx,0,25,44])};
 ctx.M={meta:m};
 for(const [k,v] of Object.entries(uav?{h:'70',v:'10',dt:'0.1'}:{h:'1.5',v:'1.5',dt:'1'}))get('g-'+k).value=v;
 get('g-cov').checked=false;
 ctx.actions.gen();
 if (get('gdl').disabled) return 'Disabled';
 const zip=await ctx.actions.scenario(), config=ctx.actions.config();
 assert.equal(config.base_stations.length,bs);assert.equal(config.receiver.mode,mode);
 const fname=city+'-'+mode+'-'+(uav?'uav':'ue')+'-'+bs+suffix;
 write('city-'+fname+'.zip', Buffer.from(await zip.arrayBuffer()));
 return get('gsum').textContent;
}
(async()=>{
 let count=0;
 for(const city of Object.keys(ctx.actions.CITY))for(const mode of ['points','route'])for(const uav of [false,true])for(const bs of [1,2]) {
  const outcome=await trial(city,mode,uav,bs);
  assert(outcome!=='Disabled');count++;
 }
 console.log('Exported',count,'cases using the archived JS and HTML defaults, coverage off.');
 console.log('Large export:',await trial('munich','points',true,16,Array.from({length:2000},(_,i)=>[i%100,Math.floor(i/100),45]),'-capacity'));
 assert.equal(await trial('etoile','route',true,1,[[146,-52,70],[146,-52,70]],'-duplicate'),'Disabled');
 assert.equal(await trial('etoile','route',true,1,[[146,-52,70],[154,-52,70],[154,-52,70]],'-lastdup'),'Disabled');
 assert.equal(ctx.actions.readPoints('x,y,z\n146,-52,70\n#1\n154,-52,70\ninvalid').out.length,2);
 assert.equal(ctx.actions.readPoints('x,y,z\n1e400,0,50').out.length,0);
 assert.equal(await trial('etoile','route',true,1,[[146,-52,70],[146.01,-52,70]],'-rounded'),'Disabled');
 console.log('Rejected non-finite CSV and duplicate route points, including rounded duplicates.');
 // edited materials and an aimed station reach the config
 ctx.st={view:'generate',city:'etoile',guse:1,gtype:0};
 ctx.G0={city:'etoile',wp:[[0,0,1.5]],bs:[[78.9,32,29,44]],aim:[[120,8]],mat:{concrete:[9,null]}};ctx.M={meta:JSON.parse(read('data/etoile/meta.json'))};
 get('g-f').value='28';ctx.actions.gen();const cf=ctx.actions.config();
 assert.equal(cf.materials.concrete.relative_permittivity,9);assert(Math.abs(cf.materials.concrete.conductivity_s_m-0.0462*Math.pow(28,0.7822))<1e-3);
 assert.equal(cf.base_stations[0].azimuth_deg,120);assert.equal(cf.base_stations[0].downtilt_deg,8);assert(!('look_at_m' in cf.base_stations[0]));
 console.log('Edited materials and station aim are written to the config.');
})().catch(e=>{console.error(e);process.exit(1)});
