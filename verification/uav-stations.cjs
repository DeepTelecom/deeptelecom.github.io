// Exercise the actual map events, flight editor, LOS computation and exported ZIPs
// without a GPU. Only the map hit-test and the rendered widgets are stand-ins.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const site=path.resolve(__dirname,'../site'), dest=path.resolve(process.argv[2]);
const read=name=>fs.readFileSync(path.resolve(site,name),'utf8');
const app=read('app.js'), html=read('index.html');
function part(start,end){
  const i=app.indexOf(start), j=app.indexOf(end,i+1);
  assert(i>=0 && j>i,start);
  return app.slice(i,j);
}
function element(){
  return {value:'',style:{},children:[],options:[{},{}],hidden:false,disabled:false,dataset:{},
    classList:{toggle(){}}, addEventListener(n,fn){this['on'+n]=fn;},
    setAttribute(n,v){this[n]=String(v);},replaceChildren(...items){this.children=items;this.options=items;},
    get valueAsNumber(){return this.value===''?NaN:Number(this.value);}};
}
const allIDs=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
const nodes={};
const get=id=>{assert(allIDs.has(id),'Missing element '+id);return nodes[id]??=element();};
const defaults={'u-cond':'pitch30_v10','u-model':'etoile_bezier','u-dens':'3','u-freq':'28','u-h':'70','u-frac':'0'};
for(const [id,val] of Object.entries(defaults))get(id).value=val;
for(const id of ['gkind','u-pilot'])get(id).children=[element(),element()];
const doc={...element(),getElementById:get,querySelectorAll(q){return q.endsWith('.uk')?[get('u-stations')]:[];},createElement:element};
let sample,point,download,materials={};
const ctx={window:{},document:doc,location:{hash:''},console,atob,TextEncoder,Blob,DataView,Uint8Array,
  addEventListener(){},setTimeout(){},clearTimeout(){},
  Option:class{constructor(text,value){this.textContent=text;this.value=value;}},
  ImageData:class{constructor(w,h){this.data=new Uint8ClampedArray(w*h*4);}},
  $:get,st:{view:'generate'},G0:{aim:[],mat:{}},M:null,canvas:element(),
  matNow:n=>materials[n],toast(){},chooseCity(){},gen(){ctx.window.dtUav.sync(ctx.st.city);ctx.actions.drawBS();},
  arm(v){ctx.st.gbs=v;},bsRows(){},spot:e=>e,inspect(){throw Error('Unexpected materials click');},
  R1:n=>Math.round(10*n)/10,V:()=>({set(...v){this.v=v;}}),
  bsG:{items:[],clear(){this.items=[];},add(...items){this.items.push(...items);}},
  lamp:{clone:()=>({position:ctxV()})},mast:{clone:()=>({position:ctxV(),scale:{}})}
};
function ctxV(){return {set(...v){this.v=v;}};}
vm.createContext(ctx);
const run=(s,file)=>vm.runInContext(s,ctx,{filename:file});
for(const f of ['zip.js','uav/bundle.js','uav/density.js','uav/echo.js','uav/stations.js'])run(read(f),f);
ctx.window.dtDisplacement=()=>({load(d,p){sample=d;point=p.slice();},pose(){}});
ctx.window.dtSave=async(name,blob)=>{download={name,blob};return name;};
run(read('uavmode.js'),'uavmode.js');
run([
  part('const uTags=', 'function redrawCity('),
  part('let tap=null;function place(e)',"seg($('tab')"),
  part('window.dtMap={toast','dispatchEvent(new Event('),
  'globalThis.actions={place,drawBS};'
].join('\n'),'planner.js');
ctx.window.dtMap.focus=()=>{};
const u=ctx.window.dtUav, editor=u.stations;
function city(k){
  const meta=JSON.parse(read('data/'+k+'/meta.json'));
  ctx.st.city=ctx.G0.city=k;ctx.M={k,meta};
  ctx.G0.bs=[[...Object.values(meta.sites)[0],44]];ctx.G0.aim=[];ctx.G0.mat={};
  if(u.on)ctx.gen();
}
const press=id=>{assert(!get(id).disabled,id+' is disabled');get(id).onclick();};
const tap=(x,y,z=0)=>ctx.actions.place({x,y,z});
const xyz=(x,y,z)=>['x','y','z'].forEach((a,i)=>get('u-bs-'+a).value=String([x,y,z][i]));
const yaml=()=>get('gcfg').textContent;
const echo=()=>Buffer.from(ctx.dtComputeEcho({...sample,tilt:ctx.window.dtUavTilt[sample.cid]},point).data);
async function save(name){
  press('u-kit');
  fs.writeFileSync(path.join(dest,name+'.zip'),Buffer.from(await download.blob.arrayBuffer()));
}
(async()=>{
  city('etoile');
  get('gkind').children[1].onclick();
  assert(u.on&&!get('u-stations').hidden);
  assert.equal(editor.list.length,1);
  assert(yaml().includes('bs_position_x: 78.92926025390625'));
  const ref=echo();
  await save('uav-reference');
  const path0=JSON.stringify(u.path());
  press('u-bs-add');assert(editor.pending&&get('u-kit').disabled);
  tap(205,-10,20);
  assert.equal(JSON.stringify(u.path()),path0);
  assert.equal(editor.list.length,2);assert.equal(editor.index,1);assert(sample.wideBand);
  assert.equal(get('u-bs-tags').children.length,2);
  assert.equal(ctx.bsG.items.length,2);assert(!editor.pending);
  assert.deepEqual([...point],[205,-10,23]);assert(!ref.equals(echo()));
  assert(yaml().includes('bs_position_z: 23\n'));
  assert.equal(ctx.G0.bs[1][3],44);
  await save('uav-two');
  assert(yaml().includes('doppler_plot_max_hz: 3200'));
  press('u-yaml');assert.equal(await download.blob.text(),yaml());
  get('u-bs-tags').children[0].onclick();assert.equal(editor.index,0);
  assert(ref.equals(echo())); // same station at the same reference frequency
  get('u-bs-echo').onchange({target:{value:'1'},stopPropagation(){}});
  press('u-bs-move'); ctx.st.gmat=true;tap(180,11.45,0);ctx.st.gmat=false;
  assert.equal(editor.list.length,2);assert.deepEqual([...point],[180,11.5,8]);
  assert.equal(JSON.stringify(u.path()),path0);
  get('u-bs-z').value='25.7';get('u-bs-z').onchange({stopPropagation(){}});
  assert(yaml().includes('bs_position_z: 25.7'));
  press('u-bs-add');xyz(180,11.5,25.7);press('u-bs-confirm');
  assert(editor.pending);assert.equal(editor.list.length,2);
  xyz(150,19,0);press('u-bs-confirm');assert(editor.pending);
  doc.onkeydown({key:'Escape'});assert(!editor.pending);assert.equal(editor.list.length,2);
  press('u-bs-add');xyz(120,21,11);press('u-bs-confirm');
  assert.equal(editor.list.length,3);assert.equal(editor.index,2);
  ctx.G0.aim=[[0,5],[35,3],[90,10]];
  get('u-bs-tabs').onclick({target:{dataset:{bs:'1'}}});press('u-bs-remove');
  assert.deepEqual([...point],[120,21,11]);assert.equal(ctx.G0.aim[1][0],90);
  assert.equal(JSON.stringify(u.path()),path0);
  tap(140,-40);tap(160,-10);tap(175,4);
  const path1=JSON.stringify(u.path());
  assert.notEqual(path1,path0);
  press('u-bs-add');tap(135.4,21,10);
  assert.equal(JSON.stringify(u.path()),path1);
  materials={concrete:[7.5,.035]};ctx.G0.mat={concrete:true};ctx.gen();
  await save('uav-custom');
  get('gkind').children[0].onclick();
  assert(!u.on);assert.equal(ctx.G0.bs.length,3);assert(get('u-bs-tags').hidden);
  ctx.G0.bs[0]=[70,29,34,21];get('gkind').children[1].onclick();editor.choose(0);
  assert.deepEqual([...point],[70,29,34]);
  press('u-bs-add');city('munich');assert(!editor.pending);assert.equal(editor.index,0);
  assert.equal(editor.list.length,1);
  for(const k of ['munich','florence']){
    city(k);press('u-bs-add');press('u-bs-confirm');
    assert.equal(editor.list.length,2);
    assert.equal(sample.run.scene,'sionna.rt.scene.'+k);
    assert.deepEqual([...point],ctx.M.meta.sites.street);
    await save('uav-'+k);
  }
  while(editor.list.length<16){press('u-bs-add');tap(10+editor.list.length,30,0);}
  assert(get('u-bs-add').disabled);assert.equal(ctx.G0.bs.length,16);
  assert.equal(get('u-bs-tags').children.length,16);
  assert.equal(ctx.bsG.items.length,30);
  while(editor.list.length>1)press('u-bs-remove');
  assert(get('u-bs-remove').hidden);assert.equal(get('u-bs-tags').children.length,1);
  for(const item of ['Open-DeepTelecom.html','DeepTelecom-stations.html']){
    const page=read('../'+item);
    for(const asset of ['uav/stations.js','uav/stations.css','uavmode.js'])assert(page.includes(read(asset)),asset+' missing from '+item);
    assert(page.includes('u.stations.place([')&&!page.includes('url(img/logo-ku.webp)'));
  }
  console.log('UAV station placement, movement, switching, selection, echoes, cancellations, deletion, city changes and 16-station limit passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
