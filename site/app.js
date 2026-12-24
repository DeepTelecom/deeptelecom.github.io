import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {LineSegments2} from './vendor/lines/LineSegments2.js';
import {LineSegmentsGeometry} from './vendor/lines/LineSegmentsGeometry.js';
import {LineMaterial} from './vendor/lines/LineMaterial.js';
import {makeIntro} from './intro.js';
import {makeGlobe} from './globe.js';

// World axes are Sionna's: x, y on the ground, z up, metres.
const $=id=>document.getElementById(id),V=(x,y,z)=>new THREE.Vector3(x,y,z),all=q=>[...document.querySelectorAll(q)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,phone=()=>innerWidth<=860;
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0)),dB=u=>-50-u/1.7;
const LO=-150,HI=-85,BAND=['3.5 GHz','10 GHz','28 GHz'];

/* ---- maps. To add one: compute data/<key>/ with Sionna RT and describe it here ---- */
const CITY={
 etoile:{n:'Paris',d:'Place de l’Étoile',sites:{roof:'Rooftop',arc:'Arc de Triomphe',street:'Street lamp'},start:[176,-100],mon:[-127,38,45],home:{t:[-70,5,30],r:[360,-290,150]},cov:[[250,-430,330],[40,0,0]],mat:[[-330,-250,190],[-60,10,0]]},
 munich:{n:'Munich',d:'Altstadt',sites:{frauenkirche:'Frauenkirche',street:'Street lamp'},start:[-120,-60],mon:[-163,65,66],home:{t:[-120,30,20],r:[220,-330,250]},cov:[[60,-370,500],[-80,10,0]],mat:[[110,-330,210],[-90,10,0]]},
 florence:{n:'Florence',d:'Centro storico',sites:{duomo:'Duomo',street:'Street lamp'},start:[-60,10],mon:[95,-27,86],home:{t:[60,-30,24],r:[-230,-330,250]},cov:[[-110,-380,510],[60,0,0]],mat:[[-190,-260,190],[70,-20,0]]}};
const LOOK={
 dusk:{stops:['#2b3a55','#50487a','#b5507f','#f08358','#ffe7b5'],sky:['#101935','#4a4377','#ffab85'],haze:'#1e2945',sun:['#ffc9a6',2.1],hemi:['#9fb4e0','#4a3f5c',1.5],tint:[1,1,1],win:1,edge:['#dfe6f5',.16],rx:'#ffffff',pulse:'#ffffff'},
 day:{stops:['#d8dee6','#f7cf9f','#ee8a5c','#b83f70','#43195c'],sky:['#6fa6d8','#b5d5ec','#f5f1e8'],haze:'#e3e9ee',sun:['#ffeccc',3],hemi:['#eef4ff','#e0cfb4',2.6],tint:[1.5,1.42,1.28],win:0,edge:['#33405c',.22],rx:'#152036',pulse:'#43195c'}};
const AT=[0,.28,.52,.76,1];
const MAT={marble:['Marble','#f0d6a2'],metal:['Metal','#6f9fd0'],concrete:['Concrete','#d9775a'],wood:['Wood','#79b58b'],brick:['Brick','#a4476a']},names=Object.keys(MAT);
const CLS=[
 {k:'level',n:'Level hover',id:'000007',tilt:0,v:0,c:11249,b:4},
 {k:'p30',n:'30° pitch, 10 m/s',id:'011252',tilt:30,v:10,c:11236,b:4},
 {k:'p45',n:'45° pitch, 10 m/s',id:'022488',tilt:45,v:10,c:11219,b:4},
 {k:'blade',n:'Single blade',id:'033705',tilt:0,v:0,c:11284,b:1}];
const TEXT={
 home:['DeepTelecom','',''],
 maps:['The city as radio sees it','A receiver walks the streets. Click any spot: the base station traces the signal to it.',''],
 coverage:['See the channel, ray by ray','Click any spot and the base station traces the signal to it.','Drag to rotate, right-drag to move, scroll to zoom. Click any spot to place the receiver.'],
 flight:['Follow a drone through the dataset','Every public sample is a 0.1-second look at a UAV somewhere on this 89 m corridor, 70 m above the street. The spinning rotors leave a micro-Doppler pattern in the echo.','The spectrograms are real files from the v1.0.0 release.'],
 materials:['Every surface has radio properties','Metal reflects almost everything; marble lets part of the signal in. In DeepTelecom a language model maps each segmented surface to its electromagnetic values, and a few channel anchors can then correct them.','This scene keeps the materials that ship with Sionna RT. Point at a building to identify it.'],
 accuracy:['From a 31-metre guess to 2.4 metres','The same UAV, located two ways. Adding the camera view and the path-loss image to the channel data shrinks the error sphere you see here.','Spheres drawn to scale.'],
 generate:['City channels','Place base stations, add receivers by clicking the map or typing their coordinates, and download everything needed to generate the data.','Double-click to start adding receivers. Drag to rotate, right-drag to move, scroll to zoom.'],
 dataset:['Dataset','',''],benchmark:['Benchmark','',''],docs:['Docs','',''],research:['Research','',''],about:['About','','']};
const PARIS=['flight','accuracy'],PAGE={dataset:4,benchmark:3,docs:5,research:2,about:0},   // pages, and the stage of the point cloud behind their title
 ALIAS={data:'dataset',bench:'benchmark',team:'about',uav:'generate',explore:'generate',maps:'generate',coverage:'generate',materials:'generate'};

const st={view:'home',city:null,site:null,band:2,cls:2,u:.42,play:!calm,pinned:false,rx:-1,look:'day',story:0,tab:0,layer:0,cut:-150,nr:7,auto:false,route:[],gbs:null,gtype:0};
// Daylight is the standard look; a viewer's own choice is remembered
try{if(localStorage.dtLook2 in LOOK)st.look=localStorage.dtLook2}catch{}
const fail=e=>{console.error(e);$('fail').hidden=false};
const getJ=f=>fetch(f).then(r=>{if(!r.ok)throw Error(f);return r.json()});

const press=(id,i)=>(typeof id=='string'?[$(id)]:id).forEach(e=>[...e.children].forEach((b,j)=>b.setAttribute('aria-pressed',j==i)));
const seg=(e,list,fn)=>e.replaceChildren(...list.map((t,i)=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>fn(i);return b}));
let tt;const toast=s=>{$('toast').textContent=s;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,3500)};
function save(filename,data){
 window.dtSave(filename,data).then(n=>toast('Download requested · '+n),e=>toast(e.message||'Could not create the download. Try again.'));
}
const zip=window.dtZip;
const gi=k=>$('g-'+k),gv=k=>+gi(k).value,PRE=[['1.5','1.5','1'],['70','10','0.1']],R1=v=>Math.round(v*10)/10;
const MAXP=2000;
// Shared city controls. Only rendering and point placement depend on the view.
function cityControls({G0,getMap,redraw,reset,hint,near,cell,matNow,focus}){
 let M=null;
 const chart=window.dtGain.create();
function setType(i){const was=st.gtype;st.gtype=i;press('gtype',i);['h','v','dt'].forEach((k,j)=>gi(k).value=PRE[i][j]);if(was!=null&&was!=i)G0.wp.forEach(p=>p[2]=+PRE[i][0]);rows();gen()}
function setUse(i){st.guse=i;press('guse',i);all('[data-v=generate] .rt').forEach(l=>l.hidden=!!i);$('gpnote').textContent=i?'One receiver at each point. Each is computed on its own.':'One receiver follows the route. Playback speed only affects the preview.';gen()}
// the table of receiver points: type the numbers, or click the map, or press + Add a point
function rows(){const b=$('gpts');if(!G0.wp.length){b.innerHTML='<tr class="e"><td colspan="5">No points yet. Double-click the map to start, press + Add a point, or import a file.</td></tr>';return}
 b.innerHTML=G0.wp.map((p,n)=>`<tr><td>${n+1}</td>${p.map((v,k)=>`<td><input type="number" step="any" ${k==2?'min="0.5" max="500"':''} value="${R1(v)}" data-n="${n}" data-k="${k}" aria-label="Point ${n+1} ${'xyz'[k]}"></td>`).join('')}<td><button class="x" data-del="${n}" aria-label="Remove point ${n+1}">×</button></td></tr>`).join('');
 b.scrollTop=b.scrollHeight}
$('gpts').addEventListener('input',e=>{const t=e.target;if(t.dataset.n==null)return;if(t.value==='')return gen(true);G0.wp[+t.dataset.n][+t.dataset.k]=+t.value;gen()});
$('gpts').addEventListener('click',e=>{const d=e.target.dataset.del;if(d==null)return;G0.wp.splice(+d,1);if(!G0.wp.length){st.adding=false;hint()}rows();gen()});
$('gadd').onclick=()=>{const w=G0.wp,l=w[w.length-1];if(w.length>=MAXP)return toast('2,000 points at most.');let p;if(l){const k=near(l[0]+12,l[1],10),c=k>=0?cell(k):null;p=c&&!st.gtype&&(c.x!==l[0]||c.y!==l[1])?[c.x,c.y,gv('h')]:[l[0]+12,l[1],l[2]]}else{const k=near(...CITY[st.city].start,12),c=k>=0?cell(k):null;p=c?[c.x,c.y,gv('h')]:[...CITY[st.city].start,gv('h')]}w.push(p);rows();gen()};
// st.gbs: null, the index of a station to move, or 'new' for a station to add
function arm(v){st.gbs=v;$('gbadd').setAttribute('aria-pressed',v=='new');$('gbadd').textContent=v=='new'?'Click a roof or a street…':'+ Add a base station';all('#gbst .mv').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.mv===v));hint()}
const MAXB=16;
function bsRows(){$('gbst').innerHTML=G0.bs.map((b,n)=>`<tr><td class="bs-id" style="--bs:${window.dtGain.byIndex(n)}">${n+1}</td>${b.map((v,k)=>`<td><input type="number" step="any" ${k==2?'min="1" max="300"':k==3?'min="-30" max="80"':''} value="${R1(v)}" data-b="${n}" data-k="${k}" aria-label="Station ${n+1} ${['x','y','height','power'][k]}"></td>`).join('')}<td><button class="mv" data-mv="${n}" aria-pressed="${st.gbs===n}" aria-label="Place station ${n+1} on the map">⌖</button></td><td>${G0.bs.length>1?`<button class="x" data-bdel="${n}" aria-label="Remove station ${n+1}">×</button>`:''}</td></tr><tr class="aim"><td></td><td colspan="6"><div class="two"><label>Azimuth°<input type="number" step="any" min="-360" max="360" placeholder="auto" value="${G0.aim[n]?.[0]??''}" data-a="${n}" data-k="0" aria-label="Station ${n+1} azimuth"></label><label>Down-tilt°<input type="number" step="any" min="-90" max="90" placeholder="auto" value="${G0.aim[n]?.[1]??''}" data-a="${n}" data-k="1" aria-label="Station ${n+1} down-tilt"></label></div></td></tr>`).join('')}
$('gbst').addEventListener('input',e=>{const t=e.target;if(t.dataset.a!=null){const n=+t.dataset.a,a=G0.aim[n]||[null,null];a[+t.dataset.k]=t.value===''?null:+t.value;G0.aim[n]=a[0]==null&&a[1]==null?null:a;return gen(true)}if(t.dataset.b==null)return;if(t.value==='')return gen(true);G0.bs[+t.dataset.b][+t.dataset.k]=+t.value;gen()});
$('gbst').addEventListener('click',e=>{const d=e.target.dataset;if(d.bdel!=null){G0.bs.splice(+d.bdel,1);G0.aim.splice(+d.bdel,1);arm(null);bsRows();gen()}else if(d.mv!=null)arm(st.gbs===+d.mv?null:+d.mv)});
$('gbadd').onclick=()=>{if(st.gbs!='new'&&G0.bs.length>=MAXB)return toast(`${MAXB} base stations at most`);arm(st.gbs=='new'?null:'new')};
// read x,y,z points from a text or CSV file

function readPoints(txt){const out=[];let skip=0;for(const line of txt.split(/\r?\n/)){const t=line.trim();if(!t||t[0]=='#')continue;const v=t.split(/[\s,;]+/).filter(Boolean).map(Number);if(v.length<2||v.slice(0,3).some(x=>!Number.isFinite(x))){skip++;continue}out.push([v[0],v[1],v.length>2?v[2]:gv('h')])}return{out,skip}}
$('gimp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>5e6)return toast('That file is too large. Keep it under 5 MB.');
 const{out,skip}=readPoints(await f.text());if(!out.length)return toast('No x, y, z numbers were found in that file.');
 const G=M.meta.grid,x1=G.x0+G.nx*G.step,y1=G.y0+G.ny*G.step,room=MAXP-G0.wp.length,add=out.slice(0,Math.max(0,room));let off=0;for(const p of add)if(p[0]<G.x0||p[0]>x1||p[1]<G.y0||p[1]>y1)off++;
 G0.wp.push(...add);rows();gen();
 toast(`Added ${add.length} point${add.length==1?'':'s'}`+(skip?`, skipped ${skip} line${skip==1?'':'s'}`:'')+(out.length>add.length?`, ${MAXP} points at most`:'')+(off?`. ${off} ${off==1?'lies':'lie'} outside the ${CITY[st.city].n} map (x ${Math.round(G.x0)} to ${Math.round(x1)}, y ${Math.round(G.y0)} to ${Math.round(y1)})`:''))};
$('gimpL').onkeydown=e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();$('gimp').click()}};
$('gexp').onclick=()=>{if(!G0.wp.length)return toast('There are no points to save.');save(`DeepTelecom_points_${st.city}.csv`,'x_m,y_m,z_m\n'+G0.wp.map(p=>p.map(R1).join(',')).join('\n')+'\n')};
function config(){const w=G0.wp,h=w.length?w.reduce((s,p)=>s+p[2]/w.length,0):gv('h'),look=w.length?w.reduce((s,p)=>[s[0]+p[0]/w.length,s[1]+p[1]/w.length],[0,0]):G0.bs[0].slice(0,2);
 return{scene:{name:st.city},radio:{frequency_ghz:gv('f'),bandwidth_mhz:gv('bw')},
  base_stations:G0.bs.map((b,n)=>{const a=G0.aim?.[n];return{name:`bs${n+1}`,position_m:b.slice(0,3).map(R1),power_dbm:R1(b[3]),...(a&&a[0]!=null?{azimuth_deg:R1(a[0]),downtilt_deg:R1(a[1]??0)}:{look_at_m:[...look.map(R1),R1(h)]})}}),
  base_station_antenna:{rows:gv('r'),columns:gv('c'),pattern:'tr38901',polarization:'V'},
  ...(Object.keys(G0.mat||{}).length?{materials:Object.fromEntries(Object.keys(G0.mat).map(n=>{const[e,s]=matNow(n);return[n,{relative_permittivity:+e.toPrecision(6),conductivity_s_m:+s.toPrecision(6)}]}))}:{}),
  receiver:{type:st.gtype?'uav':'pedestrian',...(st.guse?{mode:'points',positions_m:w.map(p=>p.map(R1))}:{mode:'route',waypoints_m:w.map(p=>p.map(R1)),speed_m_s:gv('v'),sample_every_s:gv('dt')}),antenna:{rows:1,columns:1,pattern:'iso',polarization:'V'}},
  propagation:{max_depth:gv('d'),rays:1000000,los:true,specular_reflection:true,diffuse_reflection:gi('scat').checked,refraction:gi('refr').checked,diffraction:gi('diff').checked},
  seed:1,output:{folder:'deeptelecom_out',coverage_map:gi('cov').checked?{cell_m:gv('cell'),rays:10000000}:null}}}
function gen(fromInput){M=getMap();if(!M||st.view!='generate'||M.k!==st.city)return;
 if(G0.city!=st.city){G0.city=st.city;G0.bs=[[...M.meta.sites[Object.keys(CITY[st.city].sites)[0]],44]];G0.aim=[];G0.mat={};reset();arm(null);bsRows();G0.wp=[];st.adding=false;hint();rows()}
 redraw(fromInput);
 const c=config(),rx=c.receiver,w=rx.positions_m||rx.waypoints_m;
 let L=0,duplicate=0;
 if (!st.guse) for(let i=1;i<w.length;i++){
  const d=Math.hypot(...w[i].map((v,k)=>v-w[i-1][k]));
  if(!d&&!duplicate)duplicate=i;
  L+=d;
 }
 const n=!w.length?0:st.guse?w.length:w.length<2?1:Math.floor(L/(rx.speed_m_s*rx.sample_every_s)+1e-9)+1;
 const invalid=all('[data-v=generate] input').some(i=>!i.hidden&&!i.closest('[hidden]')&&(!i.checkValidity()||i.type=='number'&&i.value===''&&i.dataset.a==null));   // azimuth and down-tilt may stay empty (auto)
 let issue='';
 if(!w.length)issue='Add at least one receiver point.';
 else if(invalid||!Number.isFinite(n)||w.some(p=>p.some(v=>!Number.isFinite(v))))issue='Check the coordinates and fields marked in red.';
 else if(n>100000)issue='Increase the sampling interval to keep the route at 100,000 positions or fewer.';
 else if(duplicate)issue='Route points '+duplicate+' and '+(duplicate+1)+' coincide at 0.1 m precision. Move or remove one.';
 $('gsum').textContent=issue||CITY[st.city].n+', '+c.radio.frequency_ghz+' GHz, '+n.toLocaleString('en')+' receiver position'+(n>1?'s':'')+(st.guse?'':' over '+Math.round(L)+' m');
 $('gdl').disabled=!!issue;$('gclr').disabled=!w.length;$('gcfg').textContent=window.dtUav?.on?window.dtUav.text():JSON.stringify(c,null,2);
 if(window.dtUav?.on)hint();
 const flight=!!window.dtUav?.on;
 $('grcor').hidden=!(st.gtype&&!st.guse&&M.meta.uav&&!flight);
 chart.update(c,M,issue||flight);
 const jump=$('grjump');
 jump.hidden=!!$('groute').hidden||!$('panel');
 jump.textContent='View path gain for '+G0.bs.length+' station'+(G0.bs.length===1?'':'s')+' ↓';
 const sites=CITY[st.city].sites;
 const free=Object.keys(sites).filter(k=>(!st.gtype||k==='roof'&&M.meta.uav)&&!G0.bs.some(b=>window.dtGain.stationKey(b,M.meta)===k));
 $('grbs').innerHTML=G0.bs.length>=MAXB?'':free.map(k=>'<button type="button" data-site="'+k+'">+ '+sites[k]+'</button>').join('');
}
$('grjump').onclick=()=>{
 $('groute').scrollIntoView({block:'start'});
 $('grplay').focus({preventScroll:true});
};
$('grbs').onclick=e=>{const k=e.target.dataset?.site;if(!k||G0.bs.length>=MAXB)return;G0.bs.push([...M.meta.sites[k],G0.bs[G0.bs.length-1][3]]);arm(null);bsRows();gen()};
// a UAV receiver route on the ray-traced corridor of the dataset, served by the rooftop station
$('grcor').onclick=()=>{const u=M?.meta.uav;if(!u)return;
 G0.wp=u.filter((p,i)=>i%5==0||i==u.length-1).map(p=>[...p]);arm(null);st.adding=false;hint();rows();gen();
 focus(u[u.length>>1]);};
function placeStation(q){
 q=q.map(R1);
 if(st.gbs==='new'){
  if(G0.bs.length>=MAXB)return toast('16 stations at most.');
  G0.bs.push([...q,G0.bs.at(-1)[3]]);
 }else if(Number.isInteger(st.gbs)&&G0.bs[st.gbs])G0.bs[st.gbs]=[...q,G0.bs[st.gbs][3]];
 else return;
 arm(null);bsRows();gen();
}
seg($('gtype'),['Pedestrian','UAV receiver'],setType);seg($('guse'),['A route','Fixed points'],setUse);
all('[data-v=generate] .fld input,[data-v=generate] .sw input').forEach(i=>i.addEventListener('input',()=>gen(true)));
$('gclr').onclick=()=>{G0.wp=[];st.adding=false;hint();rows();gen()};
const scenario=async()=>{const c=config();const r=await fetch('tools/deeptelecom_generate.txt');if(!r.ok)throw Error('script');return zip([['config.json',JSON.stringify(c,null,2)],['requirements.txt','sionna-rt==2.2.1\n'],['deeptelecom_generate.py',await r.text()],['README.txt',`DeepTelecom scenario · ${CITY[c.scene.name].n}, ${c.radio.frequency_ghz} GHz
Developed by the Digital Future Institute (DFI), Khalifa University.

This folder holds:
  config.json                your scenario: scene, frequency, base stations, receivers, materials
  deeptelecom_generate.py    the generator that reads config.json and runs Sionna RT
  README.txt                 this file

How to run it
1. Install Python 3.10 or later. Use a separate environment, for example:
     python -m venv dt-env
     source dt-env/bin/activate        (on Windows: dt-env\\Scripts\\activate)
2. Install Sionna RT, the exact version used by DeepTelecom:
     python -m pip install sionna-rt==2.2.1
   Without an NVIDIA GPU, LLVM must also be installed. Small scenarios run on a laptop;
   long routes, many bounces or large coverage maps need a GPU.
3. Check the scenario without running the simulation (needs NumPy only):
     python deeptelecom_generate.py config.json --check
4. Run the simulation:
     python deeptelecom_generate.py config.json
   To pick a GPU:  CUDA_VISIBLE_DEVICES=0 python deeptelecom_generate.py config.json

To plot every station in the website, open Load Sionna RT results and select both metadata.json and summary.csv from the same run. Keep the original settings.\n\nThe results go to the folder printed at the end. Repeated runs get a new numbered folder.
  channels.npz   complex gain, delay and Doppler of each path, and path gain per position
  paths.npz      bounce points and interaction types
  coverage.npz   path gain map, if you asked for it
  summary.csv    one row per receiver and base station: path gain (dB), received power (dBm)
  path_gain.png  path gain at each receiver, per base station
  coverage.png   coverage map of the best station, if you asked for it
  metadata.json  config, software versions, material values and SHA-256 of each file

5. Read the results in Python:
     import numpy as np
     c = np.load("deeptelecom_out/channels.npz")
     print(c["path_gain_db"])          # receiver x base station, in dB

The output is synthetic data. Scenes come with Sionna RT; building data (c) OpenStreetMap contributors.
Paper  https://arxiv.org/abs/2610.14545

If you have any issue, contact the developer of the website, Brahim Mefgouda:
mefgoudabrahim@gmail.com
`]])};
$('gdl').onclick=()=>{const city=st.city;return scenario().then(z=>save(`DeepTelecom_scenario_${city}.zip`,z),()=>toast('The script did not load. Try again.'));};
 return {gen,arm,rows,bsRows,placeStation,setType,setUse,scenario,config,chart,readPoints};
}

async function main(){
const canvas=$('map'),context=(/^#route(?:-(?:etoile|munich|florence))?$/.test(location.hash)||document.documentElement.dataset.start==='route')?null:canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'});
if(!context){
  if(location.hash==='#uav'){
    const fallback=$('fail').querySelector('.cta a');
    if(fallback){location.replace(fallback.href);return;}
  }
  return window.dtRoutePlan({st,CITY,cityControls,getJ,bytes,toast});
}
const R=new THREE.WebGLRenderer({canvas,context,antialias:true,powerPreference:'high-performance'}),PR=Math.min(devicePixelRatio,1.75);
R.setPixelRatio(PR);R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;R.shadowMap.autoUpdate=false;
const scene=new THREE.Scene();scene.fog=new THREE.Fog('#1e2945',650,2000);
const cam=new THREE.PerspectiveCamera(38,1,2,6000);cam.up.set(0,0,1);
const ctl=new OrbitControls(cam,canvas);Object.assign(ctl,{enableDamping:true,dampingFactor:.07,minDistance:60,maxDistance:1250,maxPolarAngle:1.45,zoomToCursor:true,screenSpacePanning:false,rotateSpeed:.6,autoRotateSpeed:.55});

/* ---- look: every colour is a uniform, so a change of look fades ---- */
const C=h=>new THREE.Color(h),S=h=>C(h).convertLinearToSRGB();
const U={uA:{value:null},uB:{value:null},uMa:{value:V(0,0,0)},uMb:{value:V(0,0,1)},uO:{value:new THREE.Vector2()},uExt:{value:new THREE.Vector2(1,1)},uMid:{value:new THREE.Vector2()},
 uW:{value:0},uC:{value:1},uM:{value:0},uHit:{value:-1},uCut:{value:-1},uR:{value:-1},uG:{value:0},uWin:{value:1},uMon:{value:V(0,0,1)},uTint:{value:V(1,1,1)},uS:{value:LOOK.dusk.stops.map(S)},uSky:{value:LOOK.dusk.sky.map(S)},uHz:{value:S(LOOK.dusk.haze)}};
const GL=`uniform sampler2D uA,uB;uniform vec3 uMa,uMb,uS[5],uTint;uniform vec2 uO,uExt,uMid;uniform vec3 uMon;uniform float uW,uC,uM,uHit,uR,uG,uWin,uCut;
vec3 ramp(float t){vec3 c=mix(uS[0],uS[1],smoothstep(0.,.28,t));c=mix(c,uS[2],smoothstep(.28,.52,t));c=mix(c,uS[3],smoothstep(.52,.76,t));return mix(c,uS[4],smoothstep(.76,1.,t));}
float lev(vec2 p){vec2 q=(p-uMid)/uExt+.5;float a=dot(texture2D(uA,q).rgb,uMa)+1.-dot(uMa,vec3(1.)),b=dot(texture2D(uB,q).rgb,uMb);
 float v=mix(a,b,smoothstep(0.,26.,uW-distance(p,uO)));float t=clamp((-50.-v*150.-(${LO}.))/${HI-LO}.,0.,1.);return t<uCut?0.:t;}
float ring(float d,float r,float w){return exp(-pow((r-d)/w,2.))*step(0.,r);}
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}`;
const sky=new THREE.Mesh(new THREE.SphereGeometry(4500,48,32),new THREE.ShaderMaterial({uniforms:U,side:THREE.BackSide,depthWrite:false,
 vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 d;uniform vec3 uSky[3],uHz;void main(){vec3 n=normalize(d);n.z+=.18;float west=.55+.45*dot(normalize(n.xy+1e-4),normalize(vec2(-.9,-.45)));
 vec3 hor=mix(uSky[1],uSky[2],west);vec3 c=mix(hor,uSky[1],smoothstep(0.,.16,n.z));c=mix(c,uSky[0],smoothstep(.1,.6,n.z));
 c=mix(c,uHz,smoothstep(.03,-.07,n.z));gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)/255.,1.);}`}));sky.renderOrder=-2;scene.add(sky);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(4000,4000),new THREE.ShaderMaterial({uniforms:U,transparent:true,
 vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec2 p;${GL}
 void main(){float t=lev(p);vec3 c=mix(uS[0],ramp(t),uC);c=mix(c,vec3(.56,.36,.33),uM*.75);
  float d=distance(p,uO);c=mix(c,uS[4],.55*ring(d,uW-8.,7.)*step(uW,1300.)+.3*ring(d,uR,9.)*smoothstep(900.,200.,uR));
  vec2 g=abs(fract(p/50.-.5)-.5)/fwidth(p/50.);c=mix(c,uS[4],.05*(1.-min(min(g.x,g.y),1.)));
  vec2 e=abs(p-uMid)/uExt*2.;gl_FragColor=vec4(c,1.-smoothstep(.72,1.,length(pow(e,vec2(3.)))));}`}));ground.renderOrder=-1;scene.add(ground);

/* ---- buildings ---- */
const grow=s=>s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uG;').replace('#include <begin_vertex>','#include <begin_vertex>\n{float g=clamp((uG-length(position.xy))/170.,0.,1.);g=1.-pow(1.-g,3.);transformed.z=position.z*g-.6*(1.-g);}');
const bm=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
bm.onBeforeCompile=s=>{Object.assign(s.uniforms,U);grow(s);
 s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 cm;attribute float mi;varying vec3 wp,wn,vc;varying float vi;').replace('#include <project_vertex>','wp=transformed;wn=normal;vc=cm;vi=mi;\n#include <project_vertex>');
 s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 wp,wn,vc;varying float vi;'+GL+'\nfloat hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}')
 .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(min(diffuseColor.rgb*uTint,vec3(.95)),vc*(abs(vi-uHit)<.5?1.35:(uHit>-.5?.45:1.)),uM);')
 .replace('#include <opaque_fragment>',`vec3 n=normalize(wn)*(dot(cameraPosition-wp,wn)<0.?-1.:1.);float wall=1.-smoothstep(.2,.5,abs(n.z));
  float g=lev(wp.xy+n.xy*5.),k=smoothstep(.2,.9,g)*exp(-wp.z/10.)*wall*uC;
  outgoingLight=mix(mix(outgoingLight,lin(ramp(g)),k*.6),outgoingLight+lin(ramp(g))*k*1.1,uWin);
  vec2 w=vec2(dot(wp.xy,vec2(-n.y,n.x))/2.9,(wp.z-1.)/3.5),f=fract(w),id=floor(w);float px=max(fwidth(w.x),fwidth(w.y));
  float lit=step(.8,hs(id+floor(n.xy*9.)*17.))*smoothstep(.28,.34,f.x)*smoothstep(.72,.66,f.x)*smoothstep(.2,.26,f.y)*smoothstep(.82,.76,f.y)*step(0.,id.y);
  outgoingLight+=mix(lit,.035,smoothstep(.25,.7,px))*wall*uWin*(1.-uM)*step(uMon.z,distance(wp.xy,uMon.xy))*vec3(1.,.62,.28)*.85;
  float sh=clamp(dot(outgoingLight,vec3(1.))/max(dot(diffuseColor.rgb,vec3(1.)),.01),0.,1.);outgoingLight=mix(outgoingLight,diffuseColor.rgb*(.3+.75*sh),uM);
  #include <opaque_fragment>`)};
const em=new THREE.LineBasicMaterial({color:'#dfe6f5',transparent:true,opacity:.16});em.onBeforeCompile=s=>{s.uniforms.uG=U.uG;grow(s)};
const town=new THREE.Mesh(new THREE.BufferGeometry(),bm);town.castShadow=town.receiveShadow=true;town.frustumCulled=false;
const edges=new THREE.LineSegments(new THREE.BufferGeometry(),em);edges.frustumCulled=false;scene.add(town,edges);
const hemi=new THREE.HemisphereLight('#9fb4e0','#4a3f5c',1.5),sun=new THREE.DirectionalLight('#ffc9a6',2.1);sun.position.set(-620,-310,390);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0014;sun.shadow.normalBias=.5;
Object.assign(sun.shadow.camera,{left:-640,right:640,top:560,bottom:-560,near:50,far:1800});scene.add(hemi,sun);
function build(city){const n=city.parts.reduce((s,p)=>s+p.n,0)*9,P=new Float32Array(n),A=new Float32Array(n),B=new Float32Array(n),M=new Float32Array(n/3);let o=0;const a=V(),b=V(),c=V(),col=C('#fff'),cm=C('#fff');
 for(const p of city.parts){const q=new Int16Array(bytes(p.v).buffer);cm.set(MAT[p.mat][1]);
  for(let i=0;i<q.length;i+=9){for(let k=0;k<9;k++)P[o+i+k]=q[i+k]/city.scale;
   a.fromArray(P,o+i);b.fromArray(P,o+i+3).sub(a);c.fromArray(P,o+i+6).sub(a);const flat=Math.abs(b.cross(c).normalize().z)>.35;
   col.set(p.mat=='concrete'||p.mat=='wood'?'#d8cbb6':p.mat=='brick'?'#a5807a':flat?'#7588a6':'#a9a5ab');
   for(let k=0;k<3;k++){col.toArray(A,o+i+k*3);cm.toArray(B,o+i+k*3);M[(o+i)/3+k]=names.indexOf(p.mat)}}
  o+=q.length}
 const g=new THREE.BufferGeometry(),at=(k,v,s)=>g.setAttribute(k,new THREE.BufferAttribute(v,s));at('position',P,3);at('color',A,3);at('cm',B,3);at('mi',M,1);g.computeVertexNormals();g.computeBoundingSphere();
 return{g,e:new THREE.EdgesGeometry(g,28)}}

/* ---- loading one map ---- */
const tl=new THREE.TextureLoader(),loaded={};
const loadCity=k=>loaded[k]??=(async()=>{const[city,meta]=await Promise.all([getJ(`data/${k}/city.json`),getJ(`data/${k}/meta.json`)]);
 const ids=new Uint16Array(bytes(meta.ids).buffer),at=new Int32Array(meta.grid.nx*meta.grid.ny).fill(-1);ids.forEach((g,i)=>at[g]=i);
 const tex={},px={},rays={};
 return{k,mats:city.mats,meta,ids,at,px,...build(city),
  tex:s=>tex[s]??=tl.loadAsync(`data/${k}/cover-${s}.png`).then(t=>{t.flipY=false;t.generateMipmaps=false;t.minFilter=t.magFilter=THREE.LinearFilter;const c=document.createElement('canvas');c.width=t.image.width;c.height=t.image.height;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(t.image,0,0);px[s]=g.getImageData(0,0,c.width,c.height);return t}),
  rays:s=>rays[s]??=getJ(`data/${k}/rays-${s}.json`).then(j=>{const f=(d,o)=>({d:bytes(d),o:new Uint32Array(bytes(o).buffer)});return{rx:f(j.data,j.off),uav:j.udata&&f(j.udata,j.uoff)}})}})().catch(e=>{delete loaded[k];throw e});
let M=null,cur=null;   // the map and the station on screen

/* ---- stations, receiver, rays ---- */
const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#fff');g.addColorStop(.25,'#ffffffcc');g.addColorStop(1,'#ffffff00');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const lamp=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:'#ffdcae',transparent:true,depthWrite:false,fog:false,sizeAttenuation:false}));lamp.scale.setScalar(.055);scene.add(lamp);
const mast=new THREE.Mesh(new THREE.CylinderGeometry(.35,.5,1,8).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:'#e9eef8'}));scene.add(mast);
const rm=new THREE.MeshBasicMaterial({color:'#fff',side:THREE.DoubleSide}),rxDot=new THREE.Mesh(new THREE.SphereGeometry(1.6,20,14),rm),rxRing=new THREE.Mesh(new THREE.RingGeometry(4,4.8,48),rm);scene.add(rxDot,rxRing);
const mkLine=(w,o,dt)=>{const m=new LineMaterial({linewidth:w,vertexColors:true,transparent:true,opacity:o,depthTest:dt,depthWrite:false}),l=new LineSegments2(new LineSegmentsGeometry(),m);l.frustumCulled=false;l.visible=false;scene.add(l);return l};
const rays=[mkLine(1.4,.28,false),mkLine(2.6,1,true)];
const NP=7,pp=new Float32Array(NP*3),pulse=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(pp,3)),new THREE.PointsMaterial({map:glowTex,size:20*PR,sizeAttenuation:false,transparent:true,depthTest:false,depthWrite:false,fog:false}));pulse.frustumCulled=false;scene.add(pulse);
function rec({d,o},k){let i=o[k];const h=d[i],n=h&127;if(!n)return null;const u16=j=>d[j]|d[j+1]<<8,s16=j=>(u16(j)<<16)>>16;
 const r={los:h>>7,tot:dB(d[i+3]),n:d[i+4],ds:u16(i+5)/10,p:[]};i+=7;
 for(let a=0;a<n;a++){const t=d[i],nv=t>>4,g=dB(d[i+3]),tau=u16(i+4)/10;i+=6;const v=[];for(let b=0;b<nv;b++,i+=6)v.push(V(s16(i)/50,s16(i+2)/50,s16(i+4)/50));r.p.push({type:t&15,g,tau,v})}
 return r}
const rampAt=t=>{const s=LOOK[st.look].stops,i=Math.max(1,AT.findIndex(x=>x>=t));return C(s[i-1]).lerp(C(s[i]),(t-AT[i-1])/(AT[i]-AT[i-1]))};
function level(x,y){const d=M.px[st.site],{ext,mid}=M.meta;if(!d)return-999;const i=Math.floor(((x-mid[0])/ext[0]+.5)*d.width),j=Math.floor(((y-mid[1])/ext[1]+.5)*d.height);return i<0||j<0||i>=d.width||j>=d.height?-999:dB(d.data[(j*d.width+i)*4+st.band])}
let shown=null;
function draw(r,end){shown=r&&{r,end,paths:[]};const seg=[],col=[];
 if(r){const tx=V(...M.meta.sites[st.site]),top=Math.max(...r.p.map(p=>p.g));
  for(const p of r.p.slice(0,st.nr)){const pts=[tx,...p.v,end],c=rampAt(.5+.5*Math.max(0,1-(top-p.g)/30)),len=[0];
   for(let i=1;i<pts.length;i++){seg.push(...pts[i-1],...pts[i]);col.push(c.r,c.g,c.b,c.r,c.g,c.b);len.push(len[i-1]+pts[i].distanceTo(pts[i-1]))}
   shown.paths.push({pts,len})}}
 for(const l of rays){l.visible=!!r;if(r){l.geometry.dispose();l.geometry=new LineSegmentsGeometry();l.geometry.setPositions(seg);l.geometry.setColors(col)}}
 pulse.visible=!!r&&!calm}
function pdp(r){const s=$('pdp'),w=s.clientWidth||308,h=s.clientHeight||112;s.setAttribute('viewBox',`0 0 ${w} ${h}`);
 if(!r){s.innerHTML=`<text x="0" y="${h/2}" font-size="14" fill="#56637c">No ray reaches this point.</text>`;return}
 const top=Math.max(...r.p.map(p=>p.g)),t0=Math.min(...r.p.map(p=>p.tau)),t1=Math.max(t0+60,...r.p.map(p=>p.tau)),X=t=>6+(t-t0)/(t1-t0)*(w-12),H=h-20;
 s.innerHTML=`<path d="M0 ${H+.5}H${w}" stroke="#cdd4e0"/>`+r.p.map(p=>`<path data-t="${p.tau}" d="M${X(p.tau)} ${H}V${H-Math.max(3,(1-(top-p.g)/42)*(H-4))}" stroke="${['#c8431f','#b5507f','#8592ab'][p.type]}" stroke-width="5"/>`).join('')+
 `<text x="0" y="${h-3}" font-size="13" fill="#56637c">${t0.toFixed(0)} ns</text><text x="${w}" y="${h-3}" font-size="13" fill="#56637c" text-anchor="end">${t1.toFixed(0)} ns</text>`}
const num=x=>x.toFixed(1).replace('-','−'),how=r=>!r?'':r.los?'Line of sight':'Blocked, arrives by '+(r.p[0].type==2?'diffraction':'reflection');
const cell=k=>{const g=M.ids[k],G=M.meta.grid;return V(G.x0+g%G.nx*G.step,G.y0+Math.floor(g/G.nx)*G.step,1.5)};
function setRx(k){if(!(k>=0)||!cur)return;st.rx=k;const p=cell(k);rxDot.position.copy(p);rxRing.position.set(p.x,p.y,.4);
 const r=rec(cur.rx,k),g=level(p.x,p.y),t=g>-185?num(g):r&&st.band==2?num(r.tot):null,none=r?'Very weak':'No signal';if(st.view=='coverage'||st.view=='maps'||st.story==3)draw(r,p);
 $('pg').innerHTML=t?t+' <small>dB</small>':none;$('los').textContent=how(r);$('np').textContent=r?r.n:0;$('ds').textContent=r?num(r.ds)+' ns':'None';$('live').innerHTML=t?`<b>${t} dB</b> ${how(r)}`:`<b>${none}</b>`;pdp(r)}
const introLines=mkLine(2,1,true);

function near(x,y,R=3){const G=M.meta.grid,gx=Math.round((x-G.x0)/G.step),gy=Math.round((y-G.y0)/G.step);let best=-1,bd=1e9;for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){const X=gx+i,Y=gy+j;if(X<0||Y<0||X>=G.nx||Y>=G.ny)continue;const k=M.at[Y*G.nx+X];if(k>=0&&i*i+j*j<bd){bd=i*i+j*j;best=k}}return best}

// a good first point: near (x,y), with several rays
function best(x,y){let b=-1,bs=-1e9;for(let k=0;k<M.ids.length;k++){const p=cell(k),d=Math.hypot(p.x-x,p.y-y);if(d>110)continue;const h=cur.rx.d[cur.rx.o[k]],s=(h&127)+(h>>7)*2-d/25;if(s>bs){bs=s;b=k}}return b}

/* ---- on the first page a receiver walks the streets on its own ---- */
let dir=0,nextStep=0;const DIR=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
function walk(now){const far=st.view=='coverage'?330:120;if(now<nextStep||!M||!cur)return;nextStep=now+650;const G=M.meta.grid,g=M.ids[st.rx];if(g==null)return;
 for(const t of[0,0,1,-1,2,-2,3,-3,4]){const a=(dir+t+(Math.random()<.12?1:0)+8)%8,x=g%G.nx+DIR[a][0],y=Math.floor(g/G.nx)+DIR[a][1],k=x<0||y<0||x>=G.nx||y>=G.ny?-1:M.at[y*G.nx+x];
  if(k>=0&&(M.ids.length<50||cur.rx.d[cur.rx.o[k]]&127)){const p=cell(k);if(Math.hypot(p.x-M.home.x,p.y-M.home.y)>far&&t!=4)continue;dir=a;setRx(k);return}}
 setRx(best(M.home.x,M.home.y))}

/* ---- UAV, drawn about 40 times real size ---- */
const uav=new THREE.Group(),body=new THREE.Group(),rotors=[];uav.add(body);scene.add(uav);
{const w=new THREE.MeshLambertMaterial({color:'#f4f6fb',emissive:'#5a6480'}),k=new THREE.MeshLambertMaterial({color:'#26324b'});
 const box=(x,y,z,m)=>new THREE.Mesh(new THREE.BoxGeometry(x,y,z),m);body.add(box(4.6,3,1.3,w));const eye=new THREE.Mesh(new THREE.SphereGeometry(.7,16,12),k);eye.position.set(2.2,0,-.7);body.add(eye);
 for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2,x=Math.cos(a)*5,y=Math.sin(a)*5,arm=box(5,.45,.4,w);arm.position.set(x/2,y/2,.2);arm.rotation.z=a;body.add(arm);
  const r=new THREE.Group();r.position.set(x,y,.9);const b1=box(2.9,.36,.1,k),b2=b1.clone();b1.position.x=1.45;b2.position.x=-1.45;const disc=new THREE.Mesh(new THREE.CircleGeometry(2.95,36),new THREE.MeshBasicMaterial({color:'#dfe8ff',transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false}));r.add(b1,b2,disc);r.b2=b2;r.disc=disc;body.add(r);rotors.push(r)}}
let curve=null,UP=null;const trail=mkLine(2,.9,true);
const ball=(r,c,o)=>{const g=new THREE.Group(),s=new THREE.SphereGeometry(r,64,40);g.add(new THREE.Mesh(s,new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,depthWrite:false})));
 for(const a of[0,1,2]){const t=new THREE.Mesh(new THREE.TorusGeometry(r,r>10?.16:.07,8,120),new THREE.MeshBasicMaterial({color:c}));if(a==1)t.rotation.x=Math.PI/2;if(a==2)t.rotation.y=Math.PI/2;g.add(t)}g.visible=false;scene.add(g);return g};
const b31=ball(31.05,'#e2799d',.2),b2=ball(2.43,'#f5a35c',.75);uav.visible=false;let lastU=-1;
function placeUav(){if(!curve)return;const p=curve.getPointAt(st.u),t=curve.getTangentAt(st.u);uav.position.copy(p);uav.rotation.z=Math.atan2(t.y,t.x);body.rotation.y=CLS[st.cls].tilt*Math.PI/180;
 b31.position.copy(p);b2.position.copy(p);const k=Math.round(st.u*(UP.length-1));
 if((st.view=='flight'||st.story==4)&&k!=lastU&&cur?.uav){lastU=k;const r=rec(cur.uav,k);draw(r,V(...UP[k]));$('upg').textContent=r?num(r.tot)+' dB':'No signal';$('unp').textContent=r?r.n:0}}
// UAV micro-Doppler settings in Generate: the drone flies the chosen path at its class speed, tilted, rotors turning
const showRotors=blade=>rotors.forEach((r,j)=>{r.visible=!blade||j==0;r.b2.visible=r.disc.visible=!blade});
// a car for a receiver route on the ground, drawn twice real size
const car=new THREE.Group();car.visible=false;scene.add(car);
{const pm=new THREE.MeshLambertMaterial({color:'#e8553f',emissive:'#4a1c14'}),gm=new THREE.MeshLambertMaterial({color:'#cfe3f7',emissive:'#30475f'}),tm=new THREE.MeshLambertMaterial({color:'#1d2433'});
 const bx=(x,y,z,m,px,pz)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(x,y,z),m);b.position.set(px,0,pz);car.add(b)};
 bx(4.4,1.9,.9,pm,0,.75);bx(2.3,1.7,.75,gm,-.2,1.55);
 for(const[x,y]of[[1.4,.95],[1.4,-.95],[-1.4,.95],[-1.4,-.95]]){const wh=new THREE.Mesh(new THREE.CylinderGeometry(.38,.38,.3,14),tm);wh.position.set(x,y,.38);car.add(wh)}
 car.scale.setScalar(2)}
// Speed belongs to the panel. The map only animates the selected receiver.
function flyGen(dt){
 const u=window.dtUav,m=u?.on&&u.motion();
 car.visible=false;
 // The panel owns the UAV's clock. Seeking or pausing either view
 // must move the other to the same point without a second integration.
 if(m?.pose){
   const {point,heading}=m.pose;
   uav.visible=true;rxDot.visible=rxRing.visible=trail.visible=false;
   uav.scale.setScalar(1.8);showRotors(m.blade);
   body.rotation.y=m.tilt*Math.PI/180;uav.rotation.z=heading;
   uav.position.set(point[0],point[1],point[2]);
   return;
 }
 const pose=u?.on?null:chart.tick(dt);
 const ground=!st.gtype;
 uav.visible=!!pose&&!ground;car.visible=!!pose&&ground;
 rxDot.visible=rxRing.visible=trail.visible=false;
 if(!pose)return;
 const obj=ground?car:uav;
 if(!ground){uav.scale.setScalar(1.8);showRotors(false);body.rotation.y=0;}
 obj.position.set(pose.p[0],pose.p[1],ground?0:pose.p[2]);
 obj.rotation.z=pose.heading;
}
function setCls(i){st.cls=i;const c=CLS[i];press('cls',i);$('flight-kit').href='#uav';$('flight-kit').onclick=()=>{const c=document.getElementById('u-cond');if(c){c.value=['level_v0','pitch30_v10','pitch45_v10','single_blade_v0'][i];c.dispatchEvent(new Event('change',{bubbles:true}))}};$('spec').src=`img/${c.k}.webp`;$('spec').alt=`Micro-Doppler spectrogram, ${c.n}`;$('specT').textContent=`Micro-Doppler, sample DTUAV-V1-${c.id}`;$('cn').textContent=c.c.toLocaleString('en');$('play').hidden=!c.v;
 rotors.forEach((r,j)=>{r.visible=c.b==4||j==0;r.b2.visible=r.disc.visible=c.b==4});placeUav()}

/* ---- controls ---- */
const bands=all('.band');let tags={};
const LAYER=['Path gain','Line of sight','Delay spread','Ray count'],LEG=[['−150 dB','Path gain on the street','−85 dB'],['Blocked','At 28 GHz','In sight'],['0 ns','RMS delay spread, 28 GHz','300 ns'],['0','Rays within 40 dB, 28 GHz','20']];
// layers other than path gain are painted from the ray files, one colour per receiver cell
const layers={};function layerTex(m,s,r,l){return layers[m.k+s+l]??=(()=>{const{ext,mid}=m.meta,w=Math.round(ext[0]/4),h=Math.round(ext[1]/4),d=new Uint8Array(w*h*4).fill(255),val=[];
 for(let k=0;k<m.ids.length;k++){const q=rec(r.rx,k);val[k]=!q?null:l==1?(q.los?1:.3):l==2?Math.min(1,.12+.88*q.ds/300):Math.min(1,.1+.9*q.n/20)}
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const x=(i+.5)/w*ext[0]-ext[0]/2+mid[0],y=(j+.5)/h*ext[1]-ext[1]/2+mid[1],k=near(x,y,1),t=k<0?null:val[k];if(t!=null){const v=Math.round((-50-LO-t*(HI-LO))/150*255),o=(j*w+i)*4;d[o]=d[o+1]=d[o+2]=v}}
 const x=new THREE.DataTexture(d,w,h);x.minFilter=x.magFilter=THREE.LinearFilter;x.needsUpdate=true;return x})()}
async function relight(){const m=M,s=st.site,[t,r]=await Promise.all([m.tex(s),m.rays(s)]);if(M==m&&st.site==s)light(st.layer&&st.view=='coverage'?layerTex(m,s,r,st.layer):t,m.meta.sites[s])}
function light(t,o,fresh){U.uA.value=fresh?t:U.uB.value;fresh?U.uMa.value.set(0,0,0):U.uMa.value.copy(U.uMb.value);U.uB.value=t;U.uMb.value.set(+(st.band==0),+(st.band==1),+(st.band==2));U.uO.value.set(o[0],o[1]);U.uW.value=calm?1500:0}
async function setSite(k,fresh){const m=M;st.site=k;const ks=Object.keys(CITY[st.city].sites);press('site',ks.indexOf(k));for(const j in tags)tags[j].b.setAttribute('aria-pressed',j==k);
 const[t,r]=await Promise.all([m.tex(k),m.rays(k)]);if(st.site!=k||M!=m)return;cur=r;lastU=-1;const p=m.meta.sites[k];stats();lamp.position.set(...p);mast.scale.z=p[2]<15?p[2]:2.4;mast.position.set(p[0],p[1],p[2]-mast.scale.z/2);light(st.layer&&st.view=='coverage'?layerTex(m,k,r,st.layer):t,p,fresh);if(fresh)st.rx=st.view=='maps'?best(M.home.x,M.home.y):best(...CITY[m.k].start);else if(!st.pinned&&!rec(r.rx,st.rx)){const b=best(p[0],p[1]);if(b>=0)st.rx=b}setRx(st.rx);placeUav();trace();if(st.view=='generate')gen()}
function setBand(i){st.band=i;press(bands,i);mats();if(cur){relight();setRx(st.rx);stats();trace()}}
function mats(h=-1){if(!M)return;$('mats').innerHTML='<span></span><span></span><span class="h">Permittivity</span><span class="h">Conductivity</span>'+names.filter(n=>M.mats[n]).map(n=>{const[e,s]=M.mats[n][st.band],o=names.indexOf(n)==h?'on':'';return`<i style="background:${MAT[n][1]}"></i><span class="${o}">${MAT[n][0]}</span><span class="n">${n=='metal'?'1':e.toFixed(2)}</span><span class="n">${s>1e3?'10⁷':s.toFixed(3)} S/m</span>`}).join('')}

/* change of map: the old city sinks, the new one rises around its landmark */
let swap=0,growTo=0;const wait=f=>new Promise(r=>{const t=()=>f()?r():setTimeout(t,40);t()});
async function setCity(k,site){if(st.city==k)return;$('gdl').disabled=true;const id=++swap,first=!M;st.city=k;
 all('.city').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k==k));$('mapName').textContent=CITY[k].n;$('busy').hidden=false;
 cur=null;draw(null);const job=loadCity(k);if(!first){growTo=0;job.catch(()=>{});if(!calm)await Promise.race([wait(()=>U.uG.value<=1||id!=swap),new Promise(r=>setTimeout(r,1600))])}
 const m=await job;if(id!=swap)return;M=m;M.home=V(...CITY[k].home.t);U.uMon.value.set(...CITY[k].mon);$('busy').hidden=true;
 town.geometry=m.g;edges.geometry=m.e;U.uExt.value.set(...m.meta.ext);U.uMid.value.set(...m.meta.mid);U.uG.value=calm?2000:0;growTo=2000;R.shadowMap.needsUpdate=true;
 if(m.meta.uav&&!curve){UP=m.meta.uav;curve=new THREE.CatmullRomCurve3(UP.map(p=>V(...p)));trail.geometry.setPositions(UP.slice(1).flatMap((p,i)=>i%2?[]:[...UP[i],...p]));trail.geometry.setColors(UP.slice(1).flatMap((p,i)=>i%2?[]:[1,.85,.6,1,.85,.6]))}
 $('tags').replaceChildren();tags={};for(const s in CITY[k].sites){const b=document.createElement('button'),p=m.meta.sites[s];b.textContent=CITY[k].sites[s];b.onclick=()=>setSite(s);$('tags').append(b);tags[s]={b,p:V(...p)}}
 const ks=Object.keys(CITY[k].sites);seg($('site'),Object.values(CITY[k].sites).map(s=>s=='Arc de Triomphe'?'Arc':s),i=>setSite(ks[i]));
 st.pinned=false;mats();st.route=[];route();trace();gen();go(first?2600:1400);await setSite(site||ks[0],true);
 for(const s of ks)m.rays(s),m.tex(s)}
const chooseCity=k=>{if(document.body.dataset.kind=='doc')location.hash='generate';$('maps').hidden=true;$('mapBtn').setAttribute('aria-expanded',false);if(k!='etoile'&&PARIS.includes(st.view))location.hash='generate';setCity(k).catch(fail)};
for(const box of all('.cities'))box.replaceChildren(...Object.keys(CITY).map(k=>{const b=document.createElement('button');b.className='city';b.dataset.k=k;b.innerHTML=`<img src="img/map-${k}.webp" alt=""><span><b>${CITY[k].n}</b>${CITY[k].d}</span>`;b.onclick=()=>chooseCity(k);return b}));
for(const link of all('a[data-city-plan]'))link.addEventListener('click',()=>{link.href='#route-'+(st.city||'etoile')});
$('mapBtn').onclick=()=>{const o=$('maps').hidden;$('maps').hidden=!o;$('mapBtn').setAttribute('aria-expanded',o)};
addEventListener('pointerdown',e=>{if(!$('maps').hidden&&!e.target.closest('#maps,#mapBtn')){$('maps').hidden=true;$('mapBtn').setAttribute('aria-expanded',false)}});
addEventListener('keydown',e=>{if(e.key=='Escape'&&!$('maps').hidden){$('maps').hidden=true;$('mapBtn').setAttribute('aria-expanded',false);$('mapBtn').focus()}});
const L={t:null};
function setLook(k,now){st.look=k;try{localStorage.dtLook2=k}catch{}document.documentElement.dataset.look=k;press('look',+(k=='day'));const l=LOOK[k];
 L.t={s:l.stops.map(S),sky:l.sky.map(S),hz:S(l.haze),fog:C(l.haze),sun:C(l.sun[0]),si:l.sun[1],h:C(l.hemi[0]),hg:C(l.hemi[1]),hi:l.hemi[2],tint:V(...l.tint),win:l.win,e:C(l.edge[0]),eo:l.edge[1]};if(now)fade(1);
 intro?.look(k=='day');globe?.look(k=='day');route();rm.color.set(l.rx);pulse.material.color.set(l.pulse);pulse.material.blending=lamp.material.blending=k=='dusk'?THREE.AdditiveBlending:THREE.NormalBlending;lamp.material.color.set(k=='dusk'?'#ffdcae':'#43195c');
 $('ramp').style.background=`linear-gradient(90deg,${l.stops.map((s,i)=>s+' '+AT[i]*100+'%')})`;if(cur)setRx(st.rx);lastU=-1}
function fade(f){const t=L.t;if(!t)return;U.uS.value.forEach((c,i)=>c.lerp(t.s[i],f));U.uSky.value.forEach((c,i)=>c.lerp(t.sky[i],f));U.uHz.value.lerp(t.hz,f);scene.fog.color.lerp(t.fog,f);sun.color.lerp(t.sun,f);sun.intensity+=(t.si-sun.intensity)*f;hemi.color.lerp(t.h,f);hemi.groundColor.lerp(t.hg,f);hemi.intensity+=(t.hi-hemi.intensity)*f;U.uTint.value.lerp(t.tint,f);U.uWin.value+=(t.win-U.uWin.value)*f;em.color.lerp(t.e,f);em.opacity+=(t.eo-em.opacity)*f}
seg($('look'),['Dusk','Daylight'],i=>setLook(i?'day':'dusk'));bands.forEach(b=>seg(b,BAND,setBand));seg($('cls'),CLS.map(c=>c.n),setCls);
$('play').onclick=()=>{st.play=!st.play;$('play').textContent=st.play?'Pause':'Fly'};if(calm)$('play').textContent='Fly';
$('pos').oninput=e=>{st.play=false;$('play').textContent='Fly';st.u=e.target.value/1000;placeUav()};
all('[data-copy]').forEach(b=>b.onclick=async()=>{const t=b.textContent;try{await navigator.clipboard.writeText($(b.dataset.copy).textContent);b.textContent='Copied'}catch{getSelection().selectAllChildren($(b.dataset.copy));b.textContent='Selected, press Ctrl+C'}setTimeout(()=>b.textContent=t,1800)});

/* ---- pages and menu ---- */
const land=$('land'),pages=$('pages'),hd=document.querySelector('body>header');
const bar=()=>hd.classList.toggle('solidbar',document.body.dataset.kind=='doc'&&(st.view=='home'?land.scrollTop>innerHeight*4.85:pages.scrollTop>innerHeight*.3));
land.addEventListener('scroll',bar,{passive:true});pages.addEventListener('scroll',bar,{passive:true});
const closeMenu=()=>{document.body.classList.remove('menu');$('burger').setAttribute('aria-expanded',false)};
$('burger').onclick=()=>$('burger').setAttribute('aria-expanded',document.body.classList.toggle('menu'));
addEventListener('keydown',e=>{if(e.key=='Escape'){closeMenu();st.pinned=false;if(st.gbs!=null)arm(null);else if(st.adding){st.adding=false;hint()}}});
// a click on the page you are on goes back to its top
all('.main a,.brand,.hlogos').forEach(a=>a.addEventListener('click',()=>{if(a.hash=='#'+st.view||a.hash=='#home'&&st.view=='home'){closeMenu();(st.view=='home'?land:pages).scrollTo({top:0,behavior:calm?'instant':'smooth'})}}));
$('sunBtn').onclick=()=>setLook(st.look=='day'?'dusk':'day');
$('shots').innerHTML=CLS.map(c=>`<div><img src="img/${c.k}.webp" alt="Spectrogram, ${c.n}"><h3>${c.n}</h3><p>${c.c.toLocaleString('en')} samples. Shown: DTUAV-V1-${c.id}</p></div>`).join('');
all('.foot').forEach(f=>f.innerHTML=`<div><div><span class="name">DeepTelecom</span><p>See the signal before you build the network.</p><p>A collaboration between the Digital Future Institute at Khalifa University, Zhejiang University and Great Bay University. City scenes from Sionna RT. Building data © OpenStreetMap contributors.</p><div class="orgs"><span>Developed by</span><i class="lg dfi" role="img" aria-label="Digital Future Institute"></i><i class="lg ku" role="img" aria-label="Khalifa University"></i></div></div><div><b>Make</b><a href="#generate">City channels</a><a href="#uav">UAV micro-Doppler</a><a href="#flight">The UAV flight in 3D</a><a href="#accuracy">Localization error in 3D</a></div><div><b>Use</b><a href="#dataset">Dataset</a><a href="#docs">Docs</a><a href="#benchmark">Benchmark</a><a href="en/gallery/">Sample gallery</a><a href="en/generation/">UAV generator guide</a><a href="https://github.com/kygoyuan2004/DeepTelecom_Partial">GitHub</a><a href="https://huggingface.co/datasets/KYGOYUAN/DeepTelecom_Partial/tree/v1.0.0">Hugging Face</a></div><div><b>Project</b><a href="#research">Research</a><a href="#about">About and team</a><a href="https://arxiv.org/abs/2610.14545">Paper on arXiv</a><a href="zh/" lang="zh-CN">中文</a></div></div>`);

/* ---- saving files ---- */
const tag=()=>`${st.city}_${st.site}_${BAND[st.band].replace(' ','')}`,about=()=>({data_type:'synthetic',simulator:'Sionna RT 2.2.1',scene:st.city,base_station_m:M.meta.sites[st.site],antennas:'isotropic, vertical polarization'});
const FILES=[
 ['Picture of this view','What you see now, without the panels','PNG',()=>{R.render(scene,cam);canvas.toBlob(b=>save(`DeepTelecom_${tag()}.png`,b))}],
 ['Coverage map','Path gain on a street grid, chosen station and frequency','CSV',()=>{const d=M.px[st.site],{ext,mid}=M.meta,o=['x_m,y_m,path_gain_db'];
  for(let j=0;j<d.height;j+=2)for(let i=0;i<d.width;i+=2){const g=dB(d.data[(j*d.width+i)*4+st.band]);if(g>-199.5)o.push(`${((i+.5)/d.width*ext[0]-ext[0]/2+mid[0]).toFixed(1)},${((j+.5)/d.height*ext[1]-ext[1]/2+mid[1]).toFixed(1)},${g.toFixed(1)}`)}
  save(`DeepTelecom_coverage_${tag()}.csv`,o.join('\n'))}],
 ['Rays at this receiver','Up to 7 strongest paths with every bounce point, 28 GHz','JSON',()=>{const r=rec(cur.rx,st.rx);
  save(`DeepTelecom_rays_${st.city}_${st.site}.json`,JSON.stringify({...about(),frequency_ghz:28,receiver_m:cell(st.rx).toArray(),line_of_sight:!!r?.los,rms_delay_spread_ns:r?.ds??null,paths:(r?.p||[]).map(p=>({type:['line of sight','reflection','diffraction'][p.type],path_gain_db:+p.g.toFixed(1),delay_ns:p.tau,points_m:p.v.map(v=>v.toArray().map(x=>+x.toFixed(2)))}))},null,1))}],
 ['All receivers','Line of sight, delay spread and ray count, 28 GHz','CSV',()=>{const o=['x_m,y_m,path_gain_db,line_of_sight,rms_delay_spread_ns,rays_within_40db'];
  for(let k=0;k<M.ids.length;k++){const p=cell(k),r=rec(cur.rx,k);o.push(r?`${p.x},${p.y},${r.tot.toFixed(1)},${r.los},${r.ds},${r.n}`:`${p.x},${p.y},,0,,0`)}
  save(`DeepTelecom_receivers_${st.city}_${st.site}.csv`,o.join('\n'))}],
 ['3D city with materials','OBJ model, metres, z up','ZIP',()=>{const P=M.g.attributes.position.array,I=M.g.attributes.mi.array,v=[],fc=names.map(()=>[]);
  for(let i=0;i<P.length;i+=3)v.push(`v ${P[i].toFixed(2)} ${P[i+1].toFixed(2)} ${P[i+2].toFixed(2)}`);for(let i=0;i<I.length;i+=3)fc[I[i]].push(`f ${i+1} ${i+2} ${i+3}`);
  save(`DeepTelecom_scene_${st.city}.zip`,zip([['scene.obj','# Synthetic scene from Sionna RT. Building data (c) OpenStreetMap contributors, ODbL.\nmtllib scene.mtl\n'+v.join('\n')+'\n'+names.map((n,i)=>fc[i].length?`g ${n}\nusemtl ${n}\n`+fc[i].join('\n'):'').join('\n')],
   ['scene.mtl',names.map(n=>`newmtl ${n}\nKd ${S(MAT[n][1]).toArray().map(x=>x.toFixed(3)).join(' ')}\n`).join('\n')],
   ['materials.json',JSON.stringify({frequencies_ghz:[3.5,10,28],columns:['relative_permittivity','conductivity_s_m'],materials:M.mats},null,1)]]))}]];
$('dls').replaceChildren(...FILES.map(([n,d,x,f])=>{const b=document.createElement('button');b.className='dl';b.innerHTML=`<b>${n}</b><span>${d}</span><i>${x}</i>`;b.onclick=()=>cur&&f();return b}));

/* ---- explore options ---- */
const cutN=()=>st.cut<=LO?-1:(st.cut-LO)/(HI-LO);
function setTab(i){st.tab=i;press('tab',i);all('#panel div[data-t]').forEach(e=>e.hidden=e.dataset.t!=i);$('legend').hidden=i==3;route();if(i==2)trace();if(i==0&&cur)setRx(st.rx)}
function stats(){if(!M||!cur)return;let a=0;const n=M.ids.length;for(let k=0;k<n;k++){const p=cell(k);if(level(p.x,p.y)>=Math.max(st.cut,-149.9))a++}$('cutT').textContent=`${Math.round(a/n*100)}% of street points are above ${num(st.cut).replace('.0','')} dB`}
function setLayer(i){st.layer=i;press('layer',i);[$('rl').textContent,$('rm').textContent,$('rh').textContent]=LEG[i];$('cutBox').hidden=i>0;U.uCut.value=i?-1:cutN();if(cur)relight()}
$('cut').oninput=e=>{st.cut=+e.target.value;U.uCut.value=st.layer?-1:cutN();stats()};
$('nr').oninput=e=>{st.nr=+e.target.value;$('nrT').textContent=st.nr;if(cur)setRx(st.rx)};
$('xray').onchange=e=>{const x=e.target.checked;bm.transparent=x;bm.opacity=x?.22:1;bm.depthWrite=!x;bm.needsUpdate=true};

$('auto').onchange=e=>{st.auto=e.target.checked;st.pinned=false};
$('topV').onclick=()=>{const t=ctl.target.clone();fly={a:cam.position.clone(),b:V(t.x,t.y-1,phone()?1100:900),c:t,d:t.clone(),s:performance.now(),ms:calm?1:1300}};$('reV').onclick=()=>go(1300);

/* ---- routes: the drive test, and the receiver route of a scenario ---- */
const path=mkLine(3.5,1,false),stops=new THREE.Group(),SPH=new THREE.SphereGeometry(2.4,14,10);scene.add(stops);
const G0={bs:null,wp:[],city:null,aim:[],mat:{}};
// ITU-R P.2040 models used by Sionna RT: permittivity a·f^b, conductivity c·f^d, f in GHz
const ITU={concrete:[5.24,0,.0462,.7822],brick:[3.91,0,.0238,.16],wood:[1.99,0,.0047,1.0718],glass:[6.31,0,.0036,1.3394],marble:[7.074,0,.0055,.9262],metal:[1,0,1e7,0]};
const itu=(n,f)=>{const[a,b,c,d]=ITU[n];return[a*Math.pow(f,b),c*Math.pow(f,d)]};
const fNow=()=>window.dtUav?.on?window.dtUav.freq():gv('f')||28;   // the carrier of the generator on screen
const matNow=n=>{const b=itu(n,fNow()),o=G0.mat?.[n];return[o?.[0]??b[0],o?.[1]??b[1]]},fmt=v=>v>=1e5?v.toExponential(0).replace('e+','e'):v>=10?v.toFixed(1):v>=.01?v.toFixed(3):v.toPrecision(2);
function matRows(){if(!M)return;$('gmt').innerHTML=names.filter(n=>M.mats[n]).map(n=>{const[e,s]=matNow(n),ed=!!G0.mat[n];return`<tr><td><i style="background:${MAT[n][1]}"></i></td><td>${MAT[n][0]}</td><td><input type="number" step="any" min="1" max="100" value="${+e.toPrecision(4)}" data-m="${n}" data-k="0" class="${G0.mat[n]?.[0]!=null?'ed':''}" aria-label="${MAT[n][0]} permittivity"></td><td><input type="number" step="any" min="0" value="${+s.toPrecision(4)}" data-m="${n}" data-k="1" class="${G0.mat[n]?.[1]!=null?'ed':''}" aria-label="${MAT[n][0]} conductivity"></td><td>${ed?`<button class="x" data-mr="${n}" aria-label="Reset ${MAT[n][0]}">↺</button>`:''}</td></tr>`}).join('')}
$('gmt').addEventListener('input',e=>{const t=e.target,n=t.dataset.m;if(!n||t.value===''||!t.checkValidity())return;const v=G0.mat[n]||[null,null];v[+t.dataset.k]=+t.value;G0.mat[n]=v;t.classList.add('ed');if(!t.closest('tr').querySelector('[data-mr]'))t.closest('tr').lastElementChild.innerHTML=`<button class="x" data-mr="${n}" aria-label="Reset">↺</button>`;gen(true)});
$('gmt').addEventListener('click',e=>{const n=e.target.dataset.mr;if(!n)return;delete G0.mat[n];matRows();gen();showMat(st.mhit)});
function showMat(i){st.mhit=i;const c=$('gmcard');if(i==null||i<0){c.hidden=true;U.uHit.value=-1;return}const n=names[i],[e,s]=matNow(n);U.uHit.value=i;c.hidden=false;
 c.innerHTML=`<i style="background:${MAT[n][1]}"></i><b>${MAT[n][0]}</b><b>${fNow()} GHz</b><span>Relative permittivity ${fmt(e)} · conductivity ${fmt(s)} S/m${G0.mat[n]?' · changed by you':' · ITU model'}</span>`}
function inspect(e){const r=canvas.getBoundingClientRect();m2.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(m2,cam);const h=ray.intersectObject(town)[0];showMat(h?M.g.attributes.mi.array[h.face.a]:ray.ray.intersectPlane(flat,hitP)?names.indexOf('concrete'):-1)}
$('g-showmat').onchange=e=>{st.gmat=e.target.checked;if(!st.gmat)showMat(null);else $('gmcard').hidden=true;hint()};
function route(){const g=st.view=='generate',ua=g&&!!window.dtUav?.on,show=g||st.view=='coverage'&&st.tab==2,w=ua?window.dtUav.path():g?G0.wp.map(p=>p.map(R1)):st.route,h=g?+$('g-h').value||1.5:1.5;stops.clear();path.visible=show&&w.length>1;if(!show)return;
 const c=C(st.look=='day'?'#152036':'#ffffff');const mat=new THREE.MeshBasicMaterial({color:c}),Z=p=>g?p[2]:h,line=w.length>1&&(ua||!(g&&st.guse));path.visible=line;for(const p of(ua?(window.dtUav.marks?.()||[]):w)){const z=Z(p),m=new THREE.Mesh(SPH,mat);m.position.set(p[0],p[1],z);stops.add(m);if(z>5){const l=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,z,6).rotateX(Math.PI/2),m.material);l.position.set(p[0],p[1],z/2);stops.add(l)}}
 if(line){const s=[],k=[];for(let i=1;i<w.length;i++){s.push(w[i-1][0],w[i-1][1],Z(w[i-1])+.4,w[i][0],w[i][1],Z(w[i])+.4);k.push(c.r,c.g,c.b,c.r,c.g,c.b)}path.geometry.dispose();path.geometry=new LineSegmentsGeometry();path.geometry.setPositions(s);path.geometry.setColors(k)}}
const spot=e=>{const r=canvas.getBoundingClientRect();m2.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(m2,cam);const h=ray.intersectObject(town)[0],g=ray.ray.intersectPlane(flat,V());return h&&(!g||h.distance<g.distanceTo(cam.position))?h.point:g};
let T=[],pos=0,nextD=0;
function trace(){T=[];const w=st.route;if(M&&cur&&w.length>1){let s=0;for(let i=1;i<w.length;i++){const[a,b]=[w[i-1],w[i]],L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(L/4));
  for(let j=i>1?1:0;j<=n;j++){const x=a[0]+(b[0]-a[0])*j/n,y=a[1]+(b[1]-a[1])*j/n,k=near(x,y,1),g=level(x,y),r=k<0?null:rec(cur.rx,k);T.push({d:s+L*j/n,x,y,k,g:k>=0&&g>-185?g:null,los:r?r.los:0,ds:r?r.ds:null})}s+=L}}
 const ok=T.filter(p=>p.g!=null),len=T.at(-1)?.d||0;$('dtT').textContent=!w.length?'Click two or more points on the streets. The receiver drives between them and records the signal.':w.length<2?'Now click where the route goes next.':'Click more points to extend the route.';$('dtD').disabled=!ok.length;$('dtC').disabled=!w.length;
 $('dtS').innerHTML=ok.length?`<dt>Route length</dt><dd>${Math.round(len)} m</dd><dt>Strongest</dt><dd>${num(Math.max(...ok.map(p=>p.g)))} dB</dd><dt>Weakest</dt><dd>${num(Math.min(...ok.map(p=>p.g)))} dB</dd><dt>In line of sight</dt><dd>${Math.round(ok.filter(p=>p.los).length/ok.length*100)}%</dd>`:'';
 const s=$('trace');s.style.display=T.length?'':'none';if(!T.length)return;const W=s.clientWidth||300,H=120,X=d=>d/len*W,Y=g=>8+(Math.max(-160,Math.min(-70,g))+70)/-90*(H-30);let d='',on=false;
 for(const p of T){if(p.g==null){on=false;continue}d+=`${on?'L':'M'}${X(p.d).toFixed(1)} ${Y(p.g).toFixed(1)}`;on=true}
 s.setAttribute('viewBox',`0 0 ${W} ${H}`);s.innerHTML=[-80,-110,-140].map(g=>`<path d="M0 ${Y(g)}H${W}" stroke="#cdd4e0"/><text x="${W}" y="${Y(g)-3}" text-anchor="end" font-size="13" fill="#56637c">${num(g).replace('.0','')} dB</text>`).join('')+`<path d="${d}" fill="none" stroke="#c8431f" stroke-width="2.5" stroke-linejoin="round"/><circle id="dot" r="5" fill="#152036" cx="-9"/><text x="0" y="${H-2}" font-size="13" fill="#56637c">0 m</text><text x="${W}" y="${H-2}" font-size="13" fill="#56637c" text-anchor="end">${Math.round(len)} m</text>`;s._xy=p=>[X(p.d),p.g==null?-9:Y(p.g)]}
function drive(now){if(st.tab!=2||T.length<2||!cur)return false;if(now>nextD){nextD=now+140;pos=(pos+1)%T.length;const p=T[pos];if(p.k>=0)setRx(p.k);const[x,y]=$('trace')._xy(p);$('dot')?.setAttribute('cx',x);$('dot')?.setAttribute('cy',y)}return true}
function addStop(e){const p=spot(e),k=p&&M?near(p.x,p.y):-1;if(k<0)return toast('Pick a point on a street');const c=cell(k);st.route.push([c.x,c.y]);pos=0;if(st.route.length==1)setRx(k);route();trace()}
$('dtC').onclick=()=>{st.route=[];route();trace()};
$('dtD').onclick=()=>save(`DeepTelecom_drivetest_${tag()}.csv`,['distance_m,x_m,y_m,path_gain_db,line_of_sight_28ghz,rms_delay_spread_ns_28ghz',...T.map(p=>`${p.d.toFixed(1)},${p.x.toFixed(1)},${p.y.toFixed(1)},${p.g==null?'':p.g.toFixed(1)},${p.k<0?'':p.los},${p.ds??''}`)].join('\n'));

/* ---- scenario builder ---- */
const bsG=new THREE.Group();scene.add(bsG);
const uTags=$('u-bs-tags');
let labels=[];
function drawBS(){
  bsG.clear();
  const flight=window.dtUav?.on, editor=flight?window.dtUav.stations:null;
  const list=flight?editor.list:G0.bs;
  for(const b of list.slice(1)){
    const l=lamp.clone(),m=mast.clone();
    l.position.set(b[0],b[1],b[2]);m.scale.z=b[2]<15?b[2]:3;
    m.position.set(b[0],b[1],b[2]-m.scale.z/2);bsG.add(l,m);
  }
  uTags.hidden=!flight;
  if(!flight)return;
  if(labels.length!==list.length){
    labels=list.map((_,i)=>{
      const el=document.createElement('button');
      el.type='button';el.textContent='BS '+(i+1);
      el.setAttribute('aria-label','Preview echo from BS '+(i+1));
      el.onclick=()=>editor.choose(i);
      return {el,point:V()};
    });
    uTags.replaceChildren(...labels.map(tag=>tag.el));
  }
  labels.forEach(({el,point},i)=>{
    point.set(...list[i]);el.setAttribute('aria-pressed',String(i===editor.index));
    el.disabled=editor.pending;
  });
}
function hint(){if(window.dtUav?.on){
   $('gnote').textContent=st.gmat&&!window.dtUav.stations.pending?
     'Turn off Show materials to draw the flight. You can still place a base station.':window.dtUav.hint();return
 }$('gnote').textContent=st.gbs!=null?'The next click places the base station. Press Esc to cancel.':st.gmat?'Click a building to see its material. Turn off Show materials to add points again.':st.adding?'Click to add more points. Press Esc to stop.':'Double-click the map to start adding receiver points.'}
function redrawCity(fromInput){
 if(!fromInput||!document.activeElement?.closest('#gmt'))matRows();if(st.mhit!=null&&st.gmat)showMat(st.mhit);
 if(window.dtUav?.on)window.dtUav.sync(st.city);
 const b=window.dtUav?.on?window.dtUav.stations.list[0]:G0.bs[0];lamp.position.set(b[0],b[1],b[2]);mast.scale.z=b[2]<15?b[2]:3;mast.position.set(b[0],b[1],b[2]-mast.scale.z/2);drawBS();route();
}
const {gen,arm,rows,bsRows,placeStation,setType,setUse,scenario,chart}=cityControls({
 G0,getMap:()=>M,redraw:redrawCity,reset:()=>showMat(null),hint,near,cell,matNow,
 focus:c=>{fly={a:cam.position.clone(),b:V(c[0]+120,c[1]-230,c[2]+150),c:ctl.target.clone(),d:V(c[0],c[1],c[2]*.6),s:performance.now(),ms:1300};}
});
function placeBS(e){const p=spot(e);if(p&&M)placeStation([p.x,p.y,p.z>2?p.z+3:8]);}
function addPoint(e){const p=spot(e);if(!p||!M)return;if(G0.wp.length>=MAXP)return toast(`${MAXP} points at most`);const k=near(p.x,p.y);if(!st.gtype&&(k<0||p.z>2))return toast('Click a street to add a person there');const q=st.gtype?p:cell(k);G0.wp.push([q.x,q.y,gv('h')]);rows();gen();return true}
// a double-click starts adding points; after that each click adds one, until Esc
let tap=null;function place(e){
 const u=window.dtUav;
 if(u?.on){
   if(!M||M.k!==st.city)return;
   if(u.stations.pending){
     const p=spot(e);
     if(!p)return toast('Choose a roof or a street inside the map.');
     u.stations.place([p.x,p.y,p.z>2?p.z+3:8]);
     return;
   }
   if(st.gmat)return inspect(e);
   const p=spot(e);
   if(p)u.click([R1(p.x),R1(p.y)]);
   return;
 }
 if(st.gbs!=null)return placeBS(e);if(st.gmat)return inspect(e);const t=performance.now(),again=tap&&t-tap.t<450&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<24;
 if(!st.adding){if(again){tap=null;if(addPoint(e)){st.adding=true;hint()}}else tap={t,x:e.clientX,y:e.clientY};return}
 if(again)return;tap={t,x:e.clientX,y:e.clientY};addPoint(e)}
seg($('tab'),['Signal','Layers','Drive','Save'],setTab);seg($('layer'),LAYER,setLayer);
// the reference scenario: fixed inputs, published results and a script that compares a new run with them
const refKit=async()=>{const T=async f=>{const r=await fetch(f);if(!r.ok)throw Error(f);return r.text()};
 const[cfg,gen,cmp,ref,sum]=await Promise.all(['reference/config.json','tools/deeptelecom_generate.txt','reference/compare.txt','reference/reference.json','reference/summary.csv'].map(T));
 return zip([['config.json',cfg],['deeptelecom_generate.py',gen],['compare.py',cmp],['reference.json',ref],['reference_summary.csv',sum],['requirements.txt','sionna-rt==2.2.1\n'],['README.txt',`DeepTelecom reference scenario
Developed by the Digital Future Institute (DFI), Khalifa University.

Paris (Etoile), 28 GHz, two base stations, 23 receiver positions on a street.
Run it and check that you get the published results.

1. Install Python 3.10 or later and Sionna RT 2.2.1 in a separate environment:
     python -m pip install sionna-rt==2.2.1
2. Run the scenario (about 10 s on a laptop CPU):
     python deeptelecom_generate.py config.json
3. Compare your results with the reference:
     python compare.py deeptelecom_out

compare.py checks the inputs, the software version and the checksums, then the path gain
of each base station at each position (within 0.5 dB), the delay of the strongest path
(within 1 ns) and the number of paths (within 5%). reference.json holds the reference
values and the versions used to make them. reference_summary.csv is the same as a table.
config.json sets one CPU thread ("cpu_threads": 1). This makes runs repeatable on the same
machine and removes the largest difference between computers: with many threads, weak paths
moved the path gain by about 1 dB. Other computers, Python versions or GPUs can still differ
a little. The margins allow for that; if a check fails, send the output to the team.

The output is synthetic data. Scenes come with Sionna RT; building data (c) OpenStreetMap contributors.
Paper  https://arxiv.org/abs/2610.14545

If you have any issue, contact the developer of the website, Brahim Mefgouda:
mefgoudabrahim@gmail.com
`]])};
$('refdl').onclick=()=>refKit().then(z=>save('DeepTelecom_reference_scenario.zip',z),()=>toast('The reference files did not load. Try again.'));

/* ---- opening page ---- */
$('who').innerHTML=[['Khalifa University','Abu Dhabi',['Brahim Mefgouda','Anis Bara','Hang Zou','Lina Bariah','Mérouane Debbah']],['Zhejiang University','Hangzhou',['Bohao Wang','Tianen Yuan','William Yen','Zehua Jiang','Chongwen Huang','Li Wei','Chen Zhu','Yongliang Shen','Zhaoyang Zhang']],['Great Bay University','Dongguan',['Jiguang He']]].map(([u,c,n])=>`<div><h3>${u}</h3><p>${c}</p><ul>${n.map(x=>`<li>${x}</li>`).join('')}</ul></div>`).join('');
all('[data-go]').forEach(b=>b.onclick=()=>$(b.dataset.go).scrollIntoView({behavior:calm?'auto':'smooth'}));

/* ---- camera and views ---- */
let fly=null;const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
function shot(){const c=CITY[st.city];return{generate:c.cov,maps:[c.home.t.map((v,i)=>v+c.home.r[i]),c.home.t],coverage:c.cov,materials:c.mat,flight:[[205,-165,142],[140,2,52]],accuracy:[[95,-175,165],[178,-6,55]]}[st.view]}
function go(ms=1900){if(!st.city||document.body.dataset.kind=='doc')return;const[a,b]=shot(),t=V(...b),p=V(...a).sub(t).multiplyScalar(phone()?1.3:1).add(t);if(calm||!ms){cam.position.copy(p);ctl.target.copy(t);fly=null;return}fly={a:cam.position.clone(),b:p,c:ctl.target.clone(),d:t,s:performance.now(),ms}}
function setView(v,ms){window.dtUav?.stations.cancel();v=ALIAS[v]||v;if(!TEXT[v])v='home';const doc=v=='home'||v in PAGE;st.view=v;document.body.dataset.view=v;document.body.dataset.kind=doc?'doc':'map';closeMenu();st.story=0;ctl.enabled=!doc;
 pages.hidden=!(v in PAGE);all('[data-page]').forEach(e=>e.hidden=e.dataset.page!=v);(v=='home'?land:pages).scrollTo({top:0,behavior:'instant'});bar();
all('.main a,.sub a').forEach(a=>{const on=a.hash=='#'+v||a.closest('.main')&&a.hash=='#generate'&&!doc;if(on){a.setAttribute('aria-current','page');a.parentNode.scrollTo({left:a.offsetLeft-60})}else a.removeAttribute('aria-current')});
 const[h,p,s]=TEXT[v];$('title').textContent=h;$('text').textContent=p;$('src').textContent=s;$('src').hidden=!s;document.title=v=='home'?'DeepTelecom':'DeepTelecom: '+({maps:'maps',coverage:'explore'}[v]||v);U.uCut.value=v=='coverage'&&!st.layer?cutN():-1;
 all('[data-v]').forEach(e=>e.hidden=e.dataset.v!=v);$('panel').hidden=v=='maps'||doc;$('start').hidden=v!='maps';$('panel').scrollTop=0;
 const n=v=='generate',c=v=='coverage',o=v=='maps',f=v=='flight',a=v=='accuracy';rxDot.visible=rxRing.visible=c||o;uav.visible=trail.visible=f||a;car.visible=false;uav.scale.setScalar(a?.16:1);if(f||a)setCls(st.cls);b31.visible=b2.visible=a;U.uHit.value=-1;lamp.visible=c||o||f||n;bsG.visible=n;mast.visible=v!='accuracy';$('tags').hidden=!c;$('live').hidden=!o;U.uR.value=-1;
 ctl.enableZoom=!o;lastU=-1;size();if(!c&&!f&&!o)draw(null);
 if((PARIS.includes(v)||v=='home')&&st.city&&st.city!='etoile')setCity('etoile').catch(fail);else if(f&&st.site&&st.site!='roof')setSite('roof');
 if(f&&st.band!=2)setBand(2);if(c||o)setRx(st.rx);if(st.layer&&cur)relight();placeUav();route();if(n)gen();else if(cur){const p=M.meta.sites[st.site];lamp.position.set(...p);mast.scale.z=p[2]<15?p[2]:2.4;mast.position.set(p[0],p[1],p[2]-mast.scale.z/2)}go(ms)}
// cross-fade between views, so pages and maps never cut in abruptly
let fading=0;
async function softView(v){const id=++fading;if(calm)return setView(v);const f=$('fade');f.classList.add('on');await new Promise(r=>setTimeout(r,210));if(id!=fading)return;
 setView(v);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));if(id==fading)f.classList.remove('on')}
addEventListener('hashchange',()=>softView(location.hash.slice(1)));
// On the first page a scroll leads into the map; inside the map it zooms.
canvas.addEventListener('wheel',e=>{fly=null;if(st.view=='maps'&&e.deltaY>0)location.hash='coverage'},{passive:true});

/* ---- pointer ---- */
const ray=new THREE.Raycaster(),m2=new THREE.Vector2(),flat=new THREE.Plane(V(0,0,1),0),hitP=V();let want=null,down=null;
function hover(e){if(!M)return;const r=canvas.getBoundingClientRect();m2.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(m2,cam);
 if(st.view=='materials'){const h=ray.intersectObject(town)[0],i=h?M.g.attributes.mi.array[h.face.a]:ray.ray.intersectPlane(flat,hitP)?names.indexOf('concrete'):-1;if(i!=U.uHit.value){U.uHit.value=i;mats(i)}}
 else if((st.view=='coverage'||st.view=='maps')&&ray.ray.intersectPlane(flat,hitP)){const k=near(hitP.x,hitP.y);if(k>=0){if(st.view=='maps')nextStep=performance.now()+2500;if(k!=st.rx)setRx(k)}}}
canvas.addEventListener('pointermove',e=>{if(e.buttons){canvas.classList.add('drag');return}if(st.view=='coverage'&&(st.auto||st.tab==2))return;if(!st.pinned||(st.view!='coverage'&&st.view!='maps'))want=e});
canvas.addEventListener('pointerdown',e=>{fly=null;down=[e.clientX,e.clientY]});
addEventListener('pointerup',e=>{canvas.classList.remove('drag');if(down&&e.target==canvas&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<5&&e.button==0){if(st.view=='generate')place(e);else if(st.view=='coverage'&&st.tab==2)addStop(e);else if((st.view=='coverage'&&st.tab<2)||st.view=='maps'){hover(e);st.pinned=true;if(st.view=='coverage')$('src').textContent='Receiver placed. The base station traces the signal to this point. Click another spot to move it.'}else hover(e)}down=null});
canvas.addEventListener('keydown',e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(!d||st.view!='coverage'||!M)return;e.preventDefault();for(let n=1;n<25;n++){const k=M.at[M.ids[st.rx]+d[0]*n+d[1]*n*M.meta.grid.nx]??-1;if(k>=0){setRx(k);break}}});

/* ---- frame ---- */
function size(){const w=innerWidth,h=innerHeight,s=phone(),o=st.view=='maps';R.setSize(w,h,false);cam.aspect=w/h;cam.setViewOffset(w,h,s?0:o?-w*.17:20,s?(o?h*.02:h*.168):o?-h*.06:h*.02,w,h);cam.updateProjectionMatrix();for(const l of[...rays,trail,path,introLines])l.material.resolution.set(w,h)}
addEventListener('resize',size);
const q=V(),put=(e,p,dy,show)=>{q.copy(p).project(cam);const x=(q.x+1)/2*innerWidth,y=(1-q.y)/2*innerHeight;e.style.transform=`translate(${x}px,${y}px) translate(-50%,calc(-100% - ${dy}px))`;e.style.visibility=show&&q.z<1&&y>(phone()?215:150)?'':'hidden'};
let last=performance.now();
function motion(dt,now){
 const moving=st.view==='generate'?(window.dtUav?.on?window.dtUav.motion()?.pose?.playing:chart.playing):!calm;
 if(uav.visible&&moving)rotors.forEach((r,i)=>r.rotation.z+=dt*(i%2?19:-19));
 if(shown&&!calm){const mx=Math.max(...shown.paths.map(p=>p.len.at(-1))),s=(now/2600%1)*mx*1.12;   // pulses share one speed, so they land in delay order
  pp.fill(1e6);shown.paths.forEach(({pts,len},i)=>{if(s<len.at(-1)){let j=1;while(len[j]<s)j++;q.lerpVectors(pts[j-1],pts[j],(s-len[j-1])/(len[j]-len[j-1])).toArray(pp,i*3)}});pulse.geometry.attributes.position.needsUpdate=true;
  if(st.view=='coverage'){const ns=s/.299792;for(const e of $('pdp').querySelectorAll('[data-t]'))e.style.opacity=ns>=+e.dataset.t?1:.35}}
}
let intro=null,globe=null;
// Opening page: the globe, a dive into Paris, then the real scene explained in four scroll steps.
const POSE=[[30,-120,900,-20,0,0],[300,-440,300,-50,0,10],[-330,-260,185,-75,12,18],[240,-330,240,-10,0,0],[262,-176,140,150,-2,56]],SIDE=[0,-1,1,-1,1];let ss=0;
function act(n){st.story=n;bsG.visible=false;const sig=n==3,fl=n==4;rxDot.visible=rxRing.visible=sig;uav.visible=trail.visible=fl;uav.scale.setScalar(1);b31.visible=b2.visible=false;lamp.visible=sig||fl;mast.visible=true;path.visible=false;stops.clear();U.uHit.value=-1;U.uCut.value=-1;U.uR.value=-1;lastU=-1;if(n<3)draw(null);if(sig&&cur){relight();setRx(best(M.home.x,M.home.y))}if(fl)placeUav()}
function storyFrame(dt,now,s){ss=calm?s:ss+(s-ss)*(1-Math.exp(-dt*6));const n=Math.max(1,Math.min(4,Math.round(ss)));if(n!=st.story&&cur)act(n);
 const x=Math.max(0,Math.min(4,ss<1?(ss-.58)/.42:ss)),i=Math.min(3,Math.floor(x)),t=x-i,e=t*t*(3-2*t),a=POSE[i],b=POSE[i+1],L=k=>a[k]+(b[k]-a[k])*e,o=calm?0:Math.sin(now/8000)*.1,c=Math.cos(o),q=Math.sin(o),z=phone()?1.35:1,dx=(L(0)-L(3))*z,dy=(L(1)-L(4))*z,w=innerWidth,h=innerHeight,sd=SIDE[i]+(SIDE[i+1]-SIDE[i])*e;
 cam.position.set(L(3)+dx*c-dy*q,L(4)+dx*q+dy*c,L(2)*z);cam.up.set(0,0,1);cam.lookAt(L(3),L(4),L(5));cam.aspect=w/h;cam.setViewOffset(w,h,phone()?0:sd*w*.16,phone()?h*.17:0,w,h);cam.updateProjectionMatrix();sky.position.copy(cam.position);
 U.uG.value=calm?2000:Math.max(0,(ss-.66)/.3)*720;const f=1-Math.exp(-dt*5);U.uC.value+=((n>2?1:0)-U.uC.value)*f;U.uM.value+=((n==2?1:0)-U.uM.value)*f;if(U.uW.value<1500)U.uW.value+=dt*430;
 if(n==3&&!calm)walk(now);if(n==4){if(!calm)st.u=(st.u+10*dt/88.914)%1;placeUav()}motion(dt,now);R.render(scene,cam)}
const words=all('.st>div:first-child');
const PLACES=[{lat:48.874,lon:2.295,k:'etoile',side:'l'},{lat:48.139,lon:11.574,k:'munich',side:'r'},{lat:43.773,lon:11.256,k:'florence',side:'r'}];
const pins=PLACES.map(p=>{const b=document.createElement('button');b.textContent=CITY[p.k].n;b.className=p.side;b.onclick=()=>chooseCity(p.k);$('pins').append(b);return b});
function frame(now){if(document.body.dataset.kind=='map')return mapFrame(now);const dt=Math.max(0,Math.min(.05,(now-last)/1000)),home=st.view=='home',s=(home?land:pages).scrollTop/innerHeight,w=innerWidth,h=innerHeight;last=now;fade(1-Math.exp(-dt*4));
 $('veil').style.opacity=home?Math.max(0,Math.min(1,1.35-Math.abs(s-.6)/.13)):0;
 if(home)words.forEach((e,i)=>e.style.opacity=Math.max(0,Math.min(1,i?1.75-Math.abs(s-i)*2.9:1.25-s*4.2)));
 if(!globe)return;
 if(home?s<.6:st.view=='about'){if(s>.9)return;globe.frame(dt,now,home?s:0,w,h,phone(),calm,!home);R.render(globe.scene,globe.cam);ss=.6;
  pins.forEach((b,i)=>{const p=home&&s<.2?globe.pin(i,w,h):null,on=p&&p[0]>(phone()?0:w*.4)&&p[0]<w-8&&p[1]>80&&p[1]<h-20&&(!phone()||p[1]>h*.55);b.style.visibility=on?'':'hidden';if(!on)return;const bw=b.offsetWidth+34,l=PLACES[i].side=='l'?p[0]-bw>(phone()?0:w*.4):p[0]+bw>w-6;b.classList.toggle('l',l);b.classList.toggle('r',!l);b.style.transform=`translate(${p[0]}px,${p[1]+(i==2?16:0)}px) translate(${l?'calc(-100% - 30px)':'30px'},-50%)`});return}
 pins.forEach(b=>b.style.visibility='hidden');
 if(home){if(s<5.1&&M)storyFrame(dt,now,s)}else if(s<.75){intro.frame(dt,now,PAGE[st.view],w,h,phone(),calm,true);R.render(intro.scene,intro.cam)}}
function mapFrame(now){const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
 if(fly){const t=Math.min(1,(now-fly.s)/fly.ms),k=ease(t);cam.position.lerpVectors(fly.a,fly.b,k);ctl.target.lerpVectors(fly.c,fly.d,k);if(t==1)fly=null}
 ctl.autoRotate=st.view=='maps'&&!fly&&!calm&&!down;
 if(want&&!fly){hover(want);want=null}
 const tg=ctl.target;tg.z=Math.max(0,Math.min(80,tg.z));tg.x=Math.max(-520,Math.min(520,tg.x));tg.y=Math.max(-480,Math.min(480,tg.y));ctl.update();sky.position.copy(cam.position);
 if(U.uW.value<1500)U.uW.value+=dt*430;
 if(U.uG.value!=growTo)U.uG.value=growTo?Math.min(growTo,U.uG.value+dt*480):Math.max(0,Math.min(U.uG.value,760)-dt*900);
 const cv={home:1,maps:1,generate:.75,coverage:1,flight:.8,materials:0,accuracy:.55}[st.view]??1,f=1-Math.exp(-dt*5);U.uC.value+=(cv-U.uC.value)*f;U.uM.value+=((st.view=='materials'||st.view=='generate'&&!!st.gmat)-U.uM.value)*f;fade(1-Math.exp(-dt*4));
 if(st.view=='maps'&&!calm){if(!st.pinned)walk(now);U.uR.value=now/1000%6.5*140}else if(st.view=='coverage'&&!drive(now)&&st.auto)walk(now);
 if(st.view=='flight'){const c=CLS[st.cls];if(c.v&&st.play){st.u=(st.u+c.v*dt/88.914)%1;$('pos').value=st.u*1000}placeUav()}
 if(st.view=='generate')flyGen(dt);
 motion(dt,now);
 R.render(scene,cam);
 if(st.view==='generate'&&window.dtUav?.on)for(const {el,point} of labels)put(el,point,16,true);
 if(st.view=='coverage')for(const k in tags)put(tags[k].b,tags[k].p,18,true);
 if(st.view=='maps')put($('live'),rxDot.position,16,!!cur)}
const loop=n=>{frame(n);if(!window.__test)requestAnimationFrame(loop)};

intro=makeIntro({THREE,U,sky,PR,small:phone()});globe=makeGlobe({THREE,U,sky,PR,small:phone(),places:PLACES});
{const h=$('s0');let p=null;const end=()=>{if(p){p=null;globe.drop();h.classList.remove('held')}};
 h.addEventListener('pointerdown',e=>{if(e.target.closest('a,button')||e.button)return;p=[e.clientX,e.clientY];h.classList.add('held')});
 addEventListener('pointermove',e=>{if(!p)return;const k=phone()?.32:.16;globe.drag((e.clientX-p[0])*k,e.pointerType=='touch'?0:(e.clientY-p[1])*k);p=[e.clientX,e.clientY]});addEventListener('pointerup',end);addEventListener('pointercancel',end)}
addEventListener('pointermove',e=>{const x=e.clientX/innerWidth,y=e.clientY/innerHeight;intro.pointer(x,y);globe.pointer(x,y)});
{const im=new Image();im.onload=()=>intro.spectrogram(im);im.src='img/p45.webp'}
setLook(st.look,true);setCls(2);press(bands,2);cam.position.set(40,-60,1050);ctl.target.set(0,0,0);
setTab(0);setLayer(0);arm(null);setType(0);setUse(0);setView(location.hash.slice(1)||'home');
// the UAV micro-Doppler settings (uavmode.js) share this map
window.dtMap={toast,chooseCity,city:()=>st.city,mats:()=>G0.city==st.city?Object.fromEntries(Object.keys(G0.mat||{}).map(n=>[n,matNow(n)])):{},focus:c=>{if(!c)return;const t=V(c[0],c[1],c[2]*.55);fly={a:cam.position.clone(),b:V(c[0]+150,c[1]-280,c[2]+190),c:ctl.target.clone(),d:t,s:performance.now(),ms:1300}},
 stations:()=>G0.city===st.city&&G0.bs?G0.bs.map(b=>b.slice(0,3)):null,
 street:()=>M?.meta.sites.street,
 cancelPlacement:()=>{arm(null);st.adding=false;tap=null;},
 editStation(i,p){
   // Only positions are shared. City power and aim retain their existing units.
   if(!p){G0.bs.splice(i,1);G0.aim.splice(i,1);}
   else G0.bs[i]=[...p,G0.bs[i]?.[3]??G0.bs.at(-1)[3]];
   bsRows();
 },
 placing(target){
   canvas.classList.toggle('u-bs-placing',target!==null);
   for(const {el} of labels)el.disabled=target!==null;
   hint();
 },
 redraw:()=>{if(st.view=='generate')gen()}};dispatchEvent(new Event('dtmap'));
if(window.__test)window.__dt={cam,ctl,st,frame,setView,setCity,setLook,U,go,save,scenario,FILES,addStop,G0,trace,finish(){fly=null;growTo&&(U.uG.value=growTo);U.uW.value=1600;fade(1)}};requestAnimationFrame(loop);
await setCity('etoile');
// feed the opening story with the Paris scene and its computed signal
const E=await loadCity('etoile'),er=await E.rays('roof');await E.tex('roof');if(M!=E)return;
const keep=[st.site,st.band,cur];st.site='roof';st.band=2;cur=er;
intro.city(E.g.attributes.position.array,E.g.attributes.color.array,E.g.attributes.cm.array,E.e.attributes.position.array,(x,y)=>near(x,y,1)<0?-2:Math.max(-1,(level(x,y)-LO)/(HI-LO)));
const sg=[],co=[],tx=V(...E.meta.sites.roof);
for(const[x,y]of[[-60,10],[-190,60],[-110,-60],[176,-100],[20,70],[-230,-10],[-60,130],[120,-40],[30,-60],[250,40]]){const k=best(x,y),r=rec(er.rx,k);if(r)for(const p of r.p.slice(0,4)){const pts=[tx,...p.v,cell(k)],c=rampAt(.75+.25*Math.random());for(let i=1;i<pts.length;i++){sg.push(...pts[i-1],...pts[i]);co.push(c.r,c.g,c.b,c.r,c.g,c.b)}}}
[st.site,st.band,cur]=keep;introLines.geometry.setPositions(sg);introLines.geometry.setColors(co);intro.addLines(introLines);
}
main().catch(fail);
