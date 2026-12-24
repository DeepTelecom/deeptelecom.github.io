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
function element(){
 const handlers={};
 return {children:[],setAttribute(){},addEventListener(name,fn){handlers[name]=fn;},
   dispatch(name,dataset){handlers[name]({target:{dataset}});},
   replaceChildren(...children){this.children=children;}};
}
const get=id=>elements[id]??=element();
const ctx={window:{},document:{createElement:element,getElementById:get},TextEncoder,TextDecoder,Blob,console,$:get,
 crypto:require('node:crypto').webcrypto,fetch:async f=>({ok:true,text:async()=>read(f)}),
 st:{},G0:{wp:[],bs:[],aim:[],mat:{}},M:{},all:()=>[]};
vm.createContext(ctx);
const parts=[
 pick('const CITY={','const LOOK='),
 read('zip.js'),read('generate.js'),
 pick('// ITU-R P.2040','function matRows('),
 pick('const press=(id,i)=>','async function main()'),
 'globalThis.actions={CITY,cityControls,matNow};'
];
vm.runInContext(parts.join('\n'),ctx);
const gain=ctx.window.dtGain,makeChart=gain.create;
let plot;
gain.create=()=>({update(c,map,issue){
  plot=null;
  if(!issue&&c.receiver.mode==='route'&&c.receiver.waypoints_m.length>1){
    plot=gain.preview(c,map);
    assert.equal(plot.lines.length,c.base_stations.length);
    assert(plot.lines.every(q=>q.values.length===plot.times.length));
  }
}});
Object.assign(ctx.actions,ctx.actions.cityControls({
 G0:ctx.G0,getMap:()=>ctx.M,redraw(){},reset(){},hint(){},near(){},cell(){},focus(){},matNow:ctx.actions.matNow
}));
async function trial(city,mode,uav,bs,custom=null,suffix=''){
 const m=JSON.parse(read('data/'+city+'/meta.json'));
 const stations=Object.values(m.sites);
 const xyz=custom??(city==='etoile'?[[146,-52,70],[154,-52,70]]:[[0,0,70],[8,0,70]]);
 ctx.st={view:'generate',city,guse:mode==='points'?1:0,gtype:+uav};
 Object.assign(ctx.G0,{aim:[],mat:{},city,wp:xyz.map(t=>[t[0],t[1],uav?t[2]:1.5]),bs:Array.from({length:bs},(_,idx)=>idx<stations.length?[...stations[idx],44]:[100+idx,0,25,44])});
 ctx.M={k:city,meta:m,px:{}};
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
 // Pixel centres on a 2 × 2 map hold -60, -80, -100 and -120 dB.
 // Check horizontal, vertical and four-cell interpolation independently.
 const img={width:2,height:2,data:Uint8Array.from([17,34,51,255,51,68,85,255,
                                                 85,102,119,255,119,136,153,255])};
 const grid={mid:[1,1],ext:[2,2]};
 const at=(x,y,b=0)=>gain.mapGain(img,grid,b,x,y);
 const close=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+' vs '+b);
 close(at(.5,.5),-60);close(at(1.5,1.5),-120);
 close(at(.75,.5),-65);close(at(.5,1),-80);close(at(1,1),-90);
 close(at(1,1,1),-100);close(at(1,1,2),-110);
 close(at(0,0),-60);close(at(1.99,1.99),-120);
 close(at(1-1e-11,.8),at(1+1e-11,.8));
 assert.equal(at(-.001,1),null);assert.equal(at(1,2),null);
 img.data[12]=255;
 assert.equal(at(1.2,1.2),null);
 close(at(.9,.9),(-60*.36-80*.24-100*.24)/.84);
 img.data[7]=0;assert.equal(at(1.25,.75),null);
 console.log('Verified dB interpolation, bands, edges and missing coverage.');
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
 Object.assign(ctx.G0,{city:'etoile',wp:[[0,0,1.5]],bs:[[78.9,32,29,44]],aim:[[120,8]],mat:{concrete:[9,null]}});ctx.M={k:'etoile',meta:JSON.parse(read('data/etoile/meta.json'))};
 get('g-f').value='28';ctx.actions.gen();const cf=ctx.actions.config();
 assert.equal(cf.materials.concrete.relative_permittivity,9);assert(Math.abs(cf.materials.concrete.conductivity_s_m-0.0462*Math.pow(28,0.7822))<1e-3);
 assert.equal(cf.base_stations[0].azimuth_deg,120);assert.equal(cf.base_stations[0].downtilt_deg,8);assert(!('look_at_m' in cf.base_stations[0]));
 console.log('Edited materials and station aim are written to the config.');
 // Exercise the real add, edit, remove and corridor handlers with the exported positions.
 const {gen,config,arm,placeStation,setType,setUse}=ctx.actions;
 Object.assign(ctx.G0,{wp:[[10,0,1.5],[30,0,1.5]],mat:{},aim:[[120,8]]});
 ctx.M.px={roof:{width:1,height:1,data:Uint8Array.from([80,92,100,255])}};
 setUse(0);
 const first=plot.lines[0].values;
 assert.equal(plot.lines[0].source,'City map');
 arm('new');placeStation([10,0,11.5]);
 const second=plot.lines[1].values;
 assert.equal(plot.lines.length,2);
 assert.equal(plot.lines[1].source,'Free space');
 assert.deepEqual(plot.lines[0].values,first);
 const f0=20*Math.log10(299792458/(4*Math.PI*28e9*10));
 assert(Math.abs(second[0]-f0)<1e-9);
 assert(second.at(-1)<second[0]);
 arm(1);placeStation([30,0,11.5]);
 assert.equal(config().base_stations[1].position_m[0],30);
 assert.deepEqual(plot.lines[0].values,first);
 assert.equal(plot.lines[1].values.at(-1),second[0]);
 assert.notDeepEqual(plot.lines[1].values,second);
 assert(gain.preview(config(),ctx.M,true).lines.every(l=>l.estimate));
 const g0=plot.lines[1].values[0];
 ctx.G0.bs[1][3]=19;gen();
 assert.equal(plot.lines[1].values[0],g0);
 get('g-f').value='14';gen();
 assert(plot.lines.every(l=>l.estimate));
 assert(Math.abs(plot.lines[1].values[0]-g0-20*Math.log10(2))<1e-9);
 get('g-f').value='28';
 ctx.G0.wp[0][2]=5;gen();
 assert(plot.lines.every(l=>l.estimate));
 ctx.G0.wp[0][2]=1.5;
 assert.equal(gain.freeSpace([2,3,4],[2,3,4],28),null);
 assert.equal(gain.stationKey([78.8,32,29],ctx.M.meta),undefined);
 const raw=JSON.parse(read('data/etoile/rays-roof.json'));
 const data=k=>Uint8Array.from(Buffer.from(raw[k],'base64'));
 ctx.M.ur={roof:{uav:{d:data('udata'),o:new Uint32Array(data('uoff').buffer)}}};
 const saved=config().base_stations;
 setType(1);get('grcor').onclick();
 assert.deepEqual(config().base_stations.map(s=>s.position_m),saved.map(s=>s.position_m));
 assert.equal(config().base_stations[0].azimuth_deg,120);
 assert.equal(plot.lines[0].source,'UAV corridor');
 assert(plot.lines[0].values.some(Number.isFinite));
 assert.equal(plot.lines[1].source,'Free space');
 const corridor=ctx.M.meta.uav,signal=ctx.M.ur.roof.uav,readUav=plot.lines[0].read;
 const expected=Array.from(signal.o,off=>(signal.d[off]&127)?-50-signal.d[off+3]/1.7:null);
 let transitions=0;
 for(let i=0;i<corridor.length;i++){
   if(expected[i]===null){assert.equal(readUav(corridor[i]),null);continue;}
   close(readUav(corridor[i]),expected[i]);
   if(i&&expected[i-1]!=null){
     const mid=corridor[i].map((v,j)=>(v+corridor[i-1][j])/2);
     close(readUav(mid),(expected[i-1]+expected[i])/2);
     if(expected[i]!==expected[i-1])transitions++;
   }
 }
 assert(transitions>0);assert.equal(readUav([0,0,70]),null);
 console.log('Verified all',corridor.length,'UAV corridor samples and their midpoints.');
 get('g-f').value='10';gen();
 assert(plot.lines.every(l=>l.estimate));
 get('gbst').dispatch('click',{bdel:'0'});
 assert.equal(plot.lines.length,1);assert.equal(config().base_stations[0].position_m[0],30);
 for(let i=1;i<16;i++){arm('new');placeStation([i,1,12]);}
 assert.equal(plot.lines.length,16);
 assert.equal(new Set(plot.lines.map(q=>q.colour)).size,16);
 assert(plot.lines.every(l=>l.estimate));
 console.log('Verified individual curves for add, move, remove, frequency, UAV corridor and 16 custom stations.');
 // The chart owns the speed. No map label should follow either receiver.
 const model=()=>({position:{set(...xyz){this.xyz=xyz;}},rotation:{},scale:{setScalar(){}}});
 const frame={car:model(),uav:model(),window:{},rxDot:{},rxRing:{},trail:{},body:model(),
   showRotors(){},st:ctx.st,chart:{tick:()=>plot.rt.at(.5)}};
 vm.runInNewContext(pick('function flyGen(dt)','function setCls(')+'\nthis.advance=flyGen;',frame);
 frame.advance(.1);
 assert.equal(frame.uav.visible,true);assert.equal(frame.car.visible,false);
 assert.equal(frame.uav.position.xyz[2],70);assert.equal(frame.uav.position.xyz[0],plot.rt.at(.5).p[0]);
 setType(0);frame.advance(.1);
 assert.equal(frame.uav.visible,false);assert.equal(frame.car.visible,true);
 assert.equal(frame.car.position.xyz[2],0);
 assert.equal(frame.car.position.xyz[0],plot.rt.at(.5).p[0]);
 assert(!app.includes('setSpd(')&&!app.includes("spd.id=")&&!read('generate.css').includes('#spd'));
 assert.equal(read('index.html').split('id="grvelocity"').length,2);
 assert(read('generate.js').includes("$('velocity').textContent=cfg.receiver.speed_m_s"));
 console.log('Verified 3D receiver motion and chart speed without floating labels.');
 // Replay the two reference traces and reject changed inputs or incomplete files.
 const ref=JSON.parse(read('reference/config.json')),csv=read('reference/summary.csv');
 const meta={config:ref,versions:{'sionna-rt':'2.2.1'},
   files_sha256:{'summary.csv':require('node:crypto').createHash('sha256').update(csv).digest('hex')}};
 const files=[{name:'metadata.json',text:async()=>JSON.stringify(meta)},
   {name:'summary.csv',arrayBuffer:async()=>Uint8Array.from(Buffer.from(csv)).buffer}];
 const run=await gain.loadRun(ref,files),traces=gain.preview(ref,ctx.M,false,run);
 assert.equal(traces.rt.count,23);
 assert.equal(traces.lines.length,2);
 assert.equal(traces.lines[0].read(null,0),-109.78);
 assert.equal(traces.lines[1].read(null,0),-85.43);
 assert.equal(traces.times.at(-1),88);
 csv.trim().split(/\r?\n/).slice(1).forEach((row,n)=>{
   const g=row.split(',')[5],i=Math.floor(n/2),q=traces.lines[n%2];
   assert.equal(q.values[i],g===''?null:Number(g));
   assert.equal(q.read(null,traces.times[i]),q.values[i]);
 });
 assert.throws(()=>gain.readRun(config(),meta,csv),/different configuration/);
 assert.throws(()=>gain.readRun(ref,meta,csv.slice(0,csv.lastIndexOf('23,'))),/Incomplete results/);
 assert.throws(()=>gain.readRun(ref,meta,csv.replace('123.00','125.00')),/positions differ/);
 await assert.rejects(gain.loadRun(ref,files.slice(1)),/together/);
 meta.files_sha256['summary.csv']='mismatch';
 await assert.rejects(gain.loadRun(ref,files),/checksum/);
 assert.equal(traces.lines[0].read(null,-10),traces.lines[0].values[0]);
 const keys=['etoile','munich','florence'];
 assert.deepEqual(Object.keys(ctx.actions.CITY),keys);
 const cityDirs=fs.readdirSync(path.resolve(__dirname,'../site/data'),{withFileTypes:true})
   .filter(d=>d.isDirectory()).map(d=>d.name).sort();
 assert.deepEqual(cityDirs,[...keys].sort());
 ctx.window.matchMedia=()=>({matches:false,addEventListener(){}});
 get('grrate').value='12';
 get('grlist').children=Array.from({length:2},()=>({querySelector(){return {}}}));
 const clock=makeChart();
 const paris={k:'etoile',meta:JSON.parse(read('data/etoile/meta.json')),px:{}};
 clock.update(ref,paris,false);
 assert.equal(clock.tick(-.15).p[0],ref.receiver.waypoints_m[0][0]);
 for(let i=0;i<60;i++)assert(clock.tick(.1).p.every(Number.isFinite));
 const offline=read('../Open-DeepTelecom.html');
 for (const file of ['generate.js','route-plan.js','generate.css'])assert(offline.includes(read(file)),file+' has a stale offline copy');
 const direct=read('../DeepTelecom-stations.html');
 assert.equal(direct.replace(' data-start="route"',''),offline);
 console.log('Verified three city maps, both entry points and the route clock.');
 console.log('Reference Sionna RT traces, import safeguards and offline chart parity passed.');
})().catch(e=>{console.error(e);process.exit(1)});
