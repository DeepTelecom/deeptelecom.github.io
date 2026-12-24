'use strict';
// Lightweight view when WebGL 2 is unavailable. Reuse the same inputs, chart,
// station handling and ZIP generator as the main site.
window.dtRoutePlan=async function({st,CITY,cityControls,getJ,bytes,toast}){
 const $=id=>document.getElementById(id), G0={wp:[],bs:[],mat:{},aim:[],city:null};
 const root=document.createElement('main');
 root.id='dt-plan';root.dataset.v='generate';
 document.documentElement.classList.add('plan-view');document.body.dataset.kind='plan';
 document.title='City channels · DeepTelecom';
 root.innerHTML='<div class="plan-brand"><b>DeepTelecom</b><span>City channels</span><label>City <select aria-label="City" id="plan-city"></select></label></div>'+
  '<div class="plan-top"><h1>Compare base stations</h1><div id="plan-kind"></div></div>'+
  '<div class="plan-inputs fld" id="plan-inputs"></div>'+
  '<div class="plan-cols"><section class="plan-card" id="plan-map">'+
   '<div class="plan-head"><h2>Receiver route</h2><div id="plan-add"></div></div>'+
   `<div class="plan-stage">
    <canvas id="plan-bg" aria-hidden="true"></canvas>
    <svg role="group" id="plan-svg" tabindex="0" aria-describedby="plan-help" aria-label="Route map. Use arrow keys to pan, plus and minus to zoom, 0 to fit the route."></svg>
    <div class="plan-tools" role="group" aria-label="Map view">
     <button id="plan-fit" title="Fit all route points and stations (0)"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.8"/><path d="M10 1v4m0 10v4M1 10h4m10 0h4"/></svg>Fit route</button>
     <button id="plan-area" title="Show the entire mapped area">Full area</button>
     <button id="plan-expand" aria-pressed="false" aria-label="Expand map" title="Expand map"><svg viewBox="0 0 20 20"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg><span>Expand</span></button>
    </div>
    <div class="plan-zoom" role="group" aria-label="Zoom">
     <button id="plan-in" aria-label="Zoom in" title="Zoom in (+)">+</button>
     <button id="plan-out" aria-label="Zoom out" title="Zoom out (−)">−</button>
    </div>
    <a class="plan-credit" target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
   </div>`+
   '<p id="plan-help" role="status"></p><div class="plan-actions"><button id="plan-way" aria-pressed="false">Add route points</button><button id="plan-example">Restore example</button><span id="plan-mode"></span></div></section>'+
   '<div id="plan-chart"><div id="plan-empty" class="plan-card"></div></div></div>'+
  '<div id="plan-download"></div><div id="plan-editors"><div id="plan-left"></div><div id="plan-right"></div></div>'+
  '<p class="note" id="plan-source"></p>';
 function move(target,...nodes){for(const n of nodes)root.querySelector('#'+target).append(n);}
 const group=id=>$(id).closest('section');
 move('plan-kind',$('gtype'));move('plan-mode',$('guse'));
 move('plan-inputs',...$('g-f').closest('.fld').querySelectorAll('label'),...$('g-v').closest('.fld').querySelectorAll('label'));
 move('plan-add',$('gbadd'));move('plan-chart',$('groute'));move('plan-download',group('gdl'));
 const station=group('gbst'),points=group('gpts');
 points.querySelector('h2').textContent='Receiver coordinates';
 $('gpnote').hidden=true;
 move('plan-left',station);move('plan-right',points);
 const settings=document.createElement('details');settings.innerHTML='<summary>Propagation and configuration</summary>';
 settings.append(group('g-d'),$('gcfg').closest('details'));move('plan-right',settings);
 const fail=$('fail'),status=$('toast');
 if(document.documentElement.dataset.start==='route'){
   const link=fail.querySelector('.cta a').cloneNode(true);
   link.className='plan-links';link.textContent='UAV micro-Doppler ↗';
   root.append(link);
 }else{
   const links=fail.querySelector('.cta').cloneNode(true);
   links.className='plan-links';root.append(links);
 }
 // Preserve the shared form controls when the WebGL shell is replaced.
 document.head.append($('dt-control-styles'));
 document.body.replaceChildren(root,status,fail);
 const city=$('plan-city'),svg=$('plan-svg'),canvas=$('plan-bg'),label=$('plan-help');
 for(const [k,c] of Object.entries(CITY))city.add(new Option(c.n+' · '+c.d,k));
 st.view='generate';st.guse=0;st.gtype=0;st.gbs=null;
 const requested=location.hash.replace(/^#(?:route-)?/,'');
 st.city=Object.hasOwn(CITY,requested)?requested:'etoile';
 city.value=st.city;
 const routes={
  etoile:[[-65,-39],[-17,-39],[15,-31],[39,-23],[63,-7],[87,17],[111,41],[119,57],[143,65],[191,73]],
  munich:[[-366,42],[-306,24],[-252,-6],[-228,-12],[-192,-36],[-192,-42],[-186,-48],[-180,-54]],
  florence:[[-138,-66],[-84,-60],[-78,-54],[-72,-48],[-42,-12],[-18,6]]
 };
 const sites={etoile:[-24,14,15],munich:[-297,-25,20],florence:[-85,24,20]};
 const cache={},url=f=>window.dtImg?window.dtImg(f):f;
 async function load(k){
   const path='data/'+k+'/',[meta,mesh]=await Promise.all([getJ(path+'meta.json'),getJ(path+'city.json')]);
   const m={meta,k,px:{},mesh,geometries:[]};
   m.tex=async name=>{
     const img=new Image();img.src=url(path+'cover-'+name+'.png');await img.decode();
     const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
     const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
     m.px[name]=ctx.getImageData(0,0,img.width,img.height);
   };
   m.rays=async name=>{
     const j=await getJ(path+'rays-'+name+'.json');
     return {uav:j.udata&&{d:bytes(j.udata),o:new Uint32Array(bytes(j.uoff).buffer)}};
   };
   const top=Array.from({length:4},()=>new Path2D());
   for(const part of mesh.parts){
     const v=new Int16Array(bytes(part.v).buffer),s=mesh.scale;
     for(let i=0;i<v.length;i+=9){
       const h=Math.max(v[i+2],v[i+5],v[i+8])/s;if(h<1)continue;
       const x=v[i]/s,y=v[i+1]/s,a=v[i+3]/s,b=v[i+4]/s,c=v[i+6]/s,d=v[i+7]/s;
       const det=(a-x)*(d-y)-(b-y)*(c-x);if(Math.abs(det)<.001)continue;
       const g=top[h<10?0:h<20?1:h<30?2:3];g.moveTo(x,y);
       if(det>0){g.lineTo(a,b);g.lineTo(c,d);}else{g.lineTo(c,d);g.lineTo(a,b);}
       g.closePath();
     }
   }
   m.geometries=top;return m;
 }
 let map=null,scale=1,ox=0,oy=0,drag=null,ui,width=1,height=1,view={mode:'route'};
 const xy=p=>[ox+scale*p[0],oy-scale*p[1]];
 const world=p=>[(p.x-ox)/scale,(oy-p.y)/scale];
 const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
 function hint(){
   if(st.gbs!=null){st.adding=false;label.textContent='Click the map to place BS '+(st.gbs==='new'?G0.bs.length+1:st.gbs+1)+'. Press Esc to cancel.';}
   else label.textContent=st.adding?'Tap the map to add points. Drag to pan. Press Esc when finished.':'Drag the map to pan, or drag a station or route point to move it. Scroll or pinch to zoom.';
   $('plan-way').setAttribute('aria-pressed',String(!!st.adding));
   $('gbadd').textContent=st.gbs!=null?'Cancel placement':'+ Add a base station';
   label.classList.toggle('placing',!!st.adding||st.gbs!=null);
   svg.classList.toggle('placing',!!st.adding||st.gbs!=null);
 }
 function limits(){
   const [w,h]=map.meta.ext;
   return [Math.max(.001,Math.min((width-24)/w,(height-82)/h)),Math.max(10,width/75)];
 }
 function layout(){
   const [min,max]=limits(),[mx,my]=map.meta.mid,[w,h]=map.meta.ext;
   const pts=G0.bs.concat(G0.wp).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
   if(view.mode==='area'||!pts.length&&view.mode==='route'){
     view={mode:view.mode,x:mx,y:my,s:min};
   }else if(view.mode==='route'){
     const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
     const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
     const s=Math.min((width-(width<540?66:125))/Math.max(135,x1-x0),(height-135)/Math.max(80,y1-y0));
     view={mode:'route',x:(x1+x0)/2,y:(y1+y0)/2,s:Math.max(.000001,Math.min(max,s))};
   }else{
     // Keep some mapped ground visible while allowing points close to the boundary.
     view.s=clamp(view.s,min,max);
     view.x=clamp(view.x,mx-w/2,mx+w/2);view.y=clamp(view.y,my-h/2,my+h/2);
   }
   scale=view.s;ox=width/2-scale*view.x;oy=height/2+12+scale*view.y;
   $('plan-in').disabled=scale>=max-.000001;
   $('plan-out').disabled=scale<=min+.000001;
 }
 function draw(){
   if(!map)return;
   const stage=svg.parentElement;
   width=Math.max(1,stage.clientWidth);height=Math.max(1,stage.clientHeight);
   svg.setAttribute('viewBox','0 0 '+width+' '+height);
   const d=Math.min(devicePixelRatio||1,2);
   if(canvas.width!==Math.round(d*width))canvas.width=Math.round(d*width);
   if(canvas.height!==Math.round(d*height))canvas.height=Math.round(d*height);
   layout();
   const c=canvas.getContext('2d'),[mx,my]=map.meta.mid,[w0,h0]=map.meta.ext;
   c.setTransform(d,0,0,d,0,0);c.fillStyle='#dce4ed';c.fillRect(0,0,width,height);
   c.save();c.translate(ox,oy);c.scale(scale,-scale);
   c.beginPath();c.rect(mx-w0/2,my-h0/2,w0,h0);c.clip();
   c.fillStyle='#f4f7fb';c.fillRect(mx-w0/2,my-h0/2,w0,h0);
   map.geometries.forEach((layer,i)=>{c.fillStyle=['#e5ebf2','#dde6ee','#cbd9e6','#bccfe0'][i];c.fill(layer);});
   c.restore();
   const target=width<520?52:88,u=10**Math.floor(Math.log10(target/scale));
   const metres=u*([5,2,1].find(v=>v*u*scale<=target)||1),w=metres*scale;
   const distance=metres>=1000?+(metres/1000).toFixed(2)+' km':+metres.toFixed(2)+' m';
   const lines=G0.wp.length>1&&!st.guse?'<polyline points="'+G0.wp.map(p=>xy(p).join(',')).join(' ')+'" fill="none" stroke="#fff" stroke-width="8"/><polyline points="'+G0.wp.map(p=>xy(p).join(',')).join(' ')+'" fill="none" stroke="#1a344f" stroke-width="4.5" stroke-linejoin="round"/>':'';
   svg.innerHTML='<g pointer-events="none" font-size="12" font-weight="600" fill="#294766"><g transform="translate('+(width-29)+' 105)"><rect x="-14" y="-9" width="28" height="42" rx="8" fill="white" fill-opacity=".9"/><path d="M0 10l-6 17 6-4 6 4Z"/><text text-anchor="middle" y="6">N</text></g>'+
     '<g transform="translate(0 '+(height-320)+')"><rect x="9" y="285" width="'+(w+64)+'" height="26" rx="5" fill="white" fill-opacity=".91"/><path d="M18 295v6h'+w+'v-6" stroke="#294766" stroke-width="2" fill="none"/><text x="'+(26+w)+'" y="303">'+distance+'</text></g></g>'+
     lines+G0.bs.map((b,i)=>'<line id="plan-ray'+i+'" stroke="'+window.dtGain.byIndex(i)+'" opacity=".75" stroke-width="2" stroke-dasharray="5 4" x1="'+xy(b)[0]+'" y1="'+xy(b)[1]+'" visibility="hidden"/>').join('')+
     G0.wp.map((p,i)=>'<g data-wp="'+i+'" transform="translate('+xy(p).join(' ')+')"><circle r="10" fill="transparent"/><circle r="5.5" fill="#1a344f" stroke="white" stroke-width="2"/><title>Point '+(i+1)+'</title></g>').join('')+
     G0.bs.map((b,i)=>'<g data-tower="'+i+'" transform="translate('+xy(b).join(' ')+')"><circle r="16" fill="'+window.dtGain.byIndex(i)+'" stroke="white" stroke-width="2.5"/><text y="5" text-anchor="middle" fill="white" font-weight="700" font-size="15">'+(i+1)+'</text><title>BS '+(i+1)+' at '+b.slice(0,3).map(v=>+v.toFixed(1)).join(', ')+' m</title></g>').join('')+
     '<g id="plan-marker" pointer-events="none" visibility="hidden"><circle r="17" fill="#f6a425" opacity=".3"/><circle r="9" fill="#ffb638" stroke="#132943" stroke-width="2"/><path d="M-3-5 6 0-3 5Z" fill="#132943"/></g>';
 }
 // Reframe newly imported coordinates outside the current view.
 const updateMap=()=>{
   if(map&&G0.wp.length!==map.nPoints){
     if(map.nPoints!=null&&G0.wp.length>map.nPoints&&G0.wp.slice(map.nPoints).some(p=>{
       const [x,y]=xy(p);return x<5||x>width-5||y<5||y>height-5;
     }))view={mode:'route'};
     map.nPoints=G0.wp.length;
   }
   draw();
 };
 const opts={G0,getMap:()=>map,redraw:updateMap,reset(){},hint,near:()=>-1,cell:()=>null,focus(){view={mode:'route'};draw()},matNow(){}};
 ui=cityControls(opts);
 const previous=new Map();
 function setup(data){
   view=data?.view||{mode:'route'};
   const a=Object.values(map.meta.sites);
   G0.city=map.k;G0.wp=data?data.wp:routes[map.k].map(p=>[...p,+$('g-h').value]);
   G0.bs=data?data.bs:[[...a[0],44],[...sites[map.k],44]];
   G0.aim=data?.aim||[];G0.mat={};map.nPoints=G0.wp.length;
   if(data&&data.type!==st.gtype)for(const p of G0.wp)p[2]=+$('g-h').value;
   $('g-cov').checked=data?.coverage??true;
   const size=map.meta.ext.map(v=>+(v/1000).toFixed(3)).join(' × ')+' km';
   $('plan-area').title='Show the full '+size+' area';
   $('plan-source').innerHTML='Mapped area · '+size+'. Station locations are examples. New stations start at 8 m. Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.';
   $('bsmemo').textContent='Each station appears on the route chart. Custom sites use a dashed free-space estimate until you load simulation results.';
   st.adding=false;ui.arm(null);ui.rows();ui.bsRows();ui.gen();
 }
 let revision=0;
 async function select(k){
   const id=++revision;root.inert=true;label.textContent='Loading city…';
   try{
     const next=await (cache[k]??=(load(k)));
     if(id!==revision)return;
     if(map)previous.set(map.k,{wp:G0.wp,bs:G0.bs,aim:G0.aim,type:st.gtype,view:{...view},coverage:$('g-cov').checked});
     st.city=k;map=next;city.value=k;setup(previous.get(k));
   }finally{if(id===revision)root.inert=false;}
 }
 city.onchange=()=>select(city.value).catch(()=>{city.value=st.city;toast('Could not load this city.');});
 $('plan-example').onclick=()=>setup(null);
 $('plan-way').onclick=()=>{if(st.gbs!=null)ui.arm(null);st.adding=!st.adding;hint()};
 const add=$('gbadd').onclick;
 $('gbadd').onclick=()=>{if(st.gbs!=null)ui.arm(null);else add();hint();};
 const reset=()=>{st.adding=false;ui.arm(null);hint()};
 const local=e=>{const rect=svg.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}};
 const centre=()=>({x:width/2,y:height/2+12});
 let scheduled=0;
 function requestDraw(){
   if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;draw()});
 }
 function moveView(anchor,p,s){
   const mid=centre(),[min,max]=limits();
   s=clamp(s,min,max);
   view={mode:'manual',s,x:anchor[0]-(p.x-mid.x)/s,y:anchor[1]+(p.y-mid.y)/s};
   layout();requestDraw();
 }
 function zoom(f,p=centre()){if(map&&!drag)moveView(world(p),p,scale*f)}
 $('plan-in').onclick=()=>zoom(1.4);
 $('plan-out').onclick=()=>zoom(1/1.4);
 $('plan-area').onclick=()=>{view={mode:'area'};draw()};
 $('plan-fit').onclick=()=>{view={mode:'route'};draw()};
 const toggle=$('plan-expand'),card=$('plan-map');
 function expand(on){
   document.documentElement.classList.toggle('map-expanded',on);
   toggle.setAttribute('aria-pressed',on);
   toggle.title=on?'Exit expanded map (Esc)':'Expand map';
   toggle.setAttribute('aria-label',toggle.title);
   toggle.querySelector('span').textContent=on?'Exit':'Expand';
   toggle.querySelector('path').setAttribute('d',on?'M8 3v5H3m14 0h-5V3M3 12h5v5m4 0v-5h5':'M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5');
   for(const section of [...root.children,$('plan-chart')])if(!section.contains(card))section.inert=on;
   toggle.focus({preventScroll:true});draw();
 }
 toggle.onclick=()=>expand(toggle.getAttribute('aria-pressed')!=='true');
 addEventListener('keydown',e=>{
   if(e.key!=='Escape')return;
   if(st.adding||st.gbs!=null)reset();
   else if(toggle.getAttribute('aria-pressed')==='true')expand(false);
 });
 svg.addEventListener('keydown',e=>{
   if(e.ctrlKey||e.metaKey||!map)return;
   const d={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[e.key];
   if(d){const p=centre();moveView(world(p),{x:p.x+d[0],y:p.y+d[1]},scale)}
   else if(e.key==='+'||e.key==='=')zoom(1.4);
   else if(e.key==='-')zoom(1/1.4);
   else if(e.key==='0')$('plan-fit').click();
   else return;
   e.preventDefault();
 });
 svg.addEventListener('wheel',e=>{
   if(!map||drag||e.metaKey)return;
   if((e.deltaY>0&&$('plan-out').disabled||e.deltaY<0&&$('plan-in').disabled)&&!e.ctrlKey)return;
   e.preventDefault();
   zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-150,150)*(e.ctrlKey ? .009 : .0026)),local(e));
 },{passive:false});
 const fingers=new Map();
 function span(){
   const [a,b]=fingers.values();
   return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y))};
 }
 function release(){
   fingers.clear();drag=null;svg.classList.remove('moving');draw();hint();
 }
 svg.onpointerdown=e=>{
   if(e.button!==0||!map||fingers.size>1)return;
   if(scheduled){cancelAnimationFrame(scheduled);scheduled=0;draw()}
   const start=local(e);
   fingers.set(e.pointerId,start);svg.setPointerCapture(e.pointerId);
   e.preventDefault();svg.focus({preventScroll:true});
   if(fingers.size===2){
     const mid=span();
     drag={pinch:true,anchor:world(mid),s:scale,d:mid.d};draw();hint();return;
   }
   const el=st.gbs==null?e.target.closest('[data-tower],[data-wp]'):null,tower=el?.dataset.tower;
   drag={id:e.pointerId,el,tower,i:Number(tower??el?.dataset.wp),start,anchor:world(start),s:scale,moved:false};
 };
 svg.onpointermove=e=>{
   if(!fingers.has(e.pointerId)||!drag)return;
   const p=local(e);fingers.set(e.pointerId,p);
   if(drag.pinch){
     if(fingers.size===2){const mid=span();moveView(drag.anchor,mid,drag.s*mid.d/drag.d)}
     return;
   }
   if(!drag.moved&&Math.hypot(p.x-drag.start.x,p.y-drag.start.y)<4)return;
   drag.moved=true;
   if(!drag.el){svg.classList.add('moving');moveView(drag.anchor,p,drag.s);return}
   drag.el.setAttribute('transform','translate('+p.x+' '+p.y+')');
   const [x,y]=world(p).map(v=>v.toFixed(1)),name=(drag.tower==null?'Point ':'BS ')+(drag.i+1);
   label.textContent=name+' · x '+x+' m · y '+y+' m. Release to update.';
   if(drag.tower!=null){
     const ray=$('plan-ray'+drag.i);ray.setAttribute('x1',p.x);ray.setAttribute('y1',p.y);
   }
 };
 svg.onpointercancel=svg.onlostpointercapture=e=>{if(fingers.has(e.pointerId))release()};
 svg.onpointerup=e=>{
   if(!fingers.delete(e.pointerId)||!drag)return;
   if(drag.pinch){if(!fingers.size)release();return;}
   const {el,i,tower,moved}=drag;drag=null;const p=local(e);
   svg.classList.remove('moving');
   if(p.x<0||p.y<0||p.x>width||p.y>height){draw();hint();return}
   if((!el&&moved)||(el&&!moved))return;
   const point=world(p).map(v=>Math.round(v*10)/10);
   if(st.gbs!=null||el||st.adding)view.mode='manual';
   if(st.gbs!=null)return ui.placeStation([...point,st.gbs==='new'?8:G0.bs[st.gbs][2]]);
   if(el){
     const v=tower!=null?G0.bs[i]:G0.wp[i];v.splice(0,2,...point);
   }else if(st.adding){
     if(G0.wp.length>=2000)return toast('2,000 points at most.');
     G0.wp.push([...point,+$('g-h').value]);
   }else return;
   ui.rows();ui.bsRows();ui.gen();hint();
 };
 ui.setType(0);ui.setUse(0);await select(st.city);
 if(window.ResizeObserver)new ResizeObserver(()=>{if(map&&!drag)requestDraw()}).observe(svg.parentElement);
 else addEventListener('resize',requestDraw);
 let last=null;
 function tick(now){
   const current=ui.chart.tick(last===null?0:Math.max(0,Math.min(.1,(now-last)/1000)));last=now;
   const empty=$('plan-empty');
   empty.hidden=!$('groute').hidden;
   if(!empty.hidden){
     const text=st.guse?'Choose “A route” to compare path gain over time.':$('gdl').disabled?$('gsum').textContent:'Add a second receiver point to see the route.';
     if(empty.textContent!==text)empty.textContent=text;
   }
   if(current&&$('plan-marker')){
     const [x,y]=xy(current.p),marker=$('plan-marker');
     marker.setAttribute('visibility','visible');
     marker.setAttribute('transform','translate('+x+' '+y+') rotate('+(-current.heading*180/Math.PI)+')');
     G0.bs.forEach((_,i)=>{
       const line=$('plan-ray'+i);line.setAttribute('visibility','visible');line.setAttribute('x2',x);line.setAttribute('y2',y);
     });
   }
   requestAnimationFrame(tick);
 }
 requestAnimationFrame(tick);
};
