'use strict';
// One route, clock and gain calculation for the 3D generator and its 2D view.
window.dtGain=(()=>{
 const colours=['#c8431f','#2163ad','#00856a','#784fb0','#ac6500','#be3275','#226c7c','#735138',
   '#4958b8','#567614','#873958','#007c99','#7345db','#aa430d','#157241','#5c677c'];
 const r1=x=>Math.round(x*10)/10;
 const byIndex=i=>colours[i%colours.length];
 const limit=x=>Math.max(0,Math.min(1,x));
 function route(rx){
   const points=rx.waypoints_m, dist=[0];
   for(let i=1;i<points.length;i++){
     const segment=Math.hypot(...points[i].map((v,j)=>v-points[i-1][j]));
     if(!(segment>0))throw Error('Two consecutive waypoints coincide.');
     dist.push(dist[i-1]+segment);
   }
   const length=dist.at(-1),duration=length/rx.speed_m_s,dt=rx.sample_every_s;
   const count=Math.floor(length/(rx.speed_m_s*dt)+1e-9)+1;
   function at(t) {
     const d=limit(t/duration)*length;
     let l=0,h=points.length-1;
     while(l+1<h){const i=(l+h)>>1;if(dist[i]<=d)l=i;else h=i;}
     const a=points[l],b=points[h],u=(d-dist[l])/(dist[h]-dist[l]);
     return {p:a.map((v,j)=>v+(b[j]-v)*u),heading:Math.atan2(b[1]-a[1],b[0]-a[0]),leg:l};
   }
   return {length,duration,dt,count,at,dist};
 }
 // Isotropic one-way power gain. The transmitter power belongs to received
 // power, not to path gain. A coincident transmitter and receiver has no model.
 function freeSpace(p,b,ghz){
   const d=Math.hypot(p[0]-b[0],p[1]-b[1],p[2]-b[2]);
   return d<1e-7 ? null : 20*Math.log10(299792458/(4*Math.PI*ghz*1e9*d));
 }
 function stationKey(b,meta){
   return Object.keys(meta.sites).find(k=>meta.sites[k].every((x,j)=>r1(x)===r1(b[j])));
 }
 // The RGB bands store quantized dB samples at pixel centres. Interpolate
 // the preview in that domain and keep the coverage mask at native resolution.
 function mapGain(img,meta,band,x,y){
   const {width:w,height:h,data}=img,{mid,ext}=meta;
   const u=((x-mid[0])/ext[0]+.5)*w,v=((y-mid[1])/ext[1]+.5)*h;
   if(!(u>=0&&v>=0&&u<w&&v<h))return null;
   const i=Math.floor(u),j=Math.floor(v);
   const dx=u-i-.5,dy=v-j-.5,fx=Math.abs(dx),fy=Math.abs(dy);
   const ii=Math.min(w-1,Math.max(0,i+Math.sign(dx)));
   const jj=Math.min(h-1,Math.max(0,j+Math.sign(dy)));
   function sample(a,b){
     const offset=4*(b*w+a),g=-50-data[offset+band]/1.7;
     return data[offset+3]!==0&&g>-185?g:null;
   }
   const centre=sample(i,j);
   if(centre===null)return null;
   if(fx<1e-10&&fy<1e-10)return centre;
   const horizontal=sample(ii,j),vertical=sample(i,jj);
   if(horizontal===null&&vertical===null)return centre;
   const diagonal=sample(ii,jj);
   // Renormalize around missing neighbours. Never extend coverage into
   // a masked cell or combine two cells that only touch across a gap.
   const a=(1-fx)*(1-fy),b=horizontal===null?0:fx*(1-fy);
   const c=vertical===null?0:(1-fx)*fy,d=diagonal===null?0:fx*fy;
   return (a*centre+b*(horizontal??0)+c*(vertical??0)+d*(diagonal??0))/(a+b+c+d);
 }
 function corridorReader(points,data){
   const gains=points.map((_,i)=>{
     const offset=data.o[i];
     return offset!=null&&(data.d[offset]&127)?-50-data.d[offset+3]/1.7:null;
   });
   // Project onto adjacent recorded samples along the curved corridor.
   function locate([x,y,z]){
     let best=2.5*2.5,match=null;
     for(let i=1;i<points.length;i++){
       const a=points[i-1],b=points[i];
       const dx=b[0]-a[0],dy=b[1]-a[1],s=dx*dx+dy*dy;
       if(!s)continue;
       const f=limit(((x-a[0])*dx+(y-a[1])*dy)/s);
       const d=(x-a[0]-f*dx)**2+(y-a[1]-f*dy)**2;
       if(d<best&&Math.abs(z-a[2]-f*(b[2]-a[2]))<.1){best=d;match={i,f};}
     }
     return match;
   }
   function read(p){
     const hit=locate(p);if(!hit)return null;
     const {i,f}=hit,a=gains[i-1],b=gains[i];
     if(f<1e-10)return a;
     if(f>1-1e-10)return b;
     return a===null||b===null?null:a+f*(b-a);
   }
   return {locate,read};
 }
 function recorded(map,k,rx,f,points){
   if(!k)return;
   const {meta}=map;
   if(rx.type==='uav'){
     if(f!==28||k!=='roof'||!meta.uav||rx.waypoints_m.some(p=>p[2]!==70))return;
     const data=map.ur?.[k]?.uav;
     if(!data)return;
     const {locate,read}=corridorReader(meta.uav,data);
     if(!rx.waypoints_m.every(locate)||!points.every(locate))return;
     return {source:'UAV corridor',read};
   }
   const band=[3.5,10,28].indexOf(f),img=map.px?.[k];
   if(!img||band<0||rx.waypoints_m.some(p=>p[2]!==1.5))return;
   return {source:'City map',read:([x,y])=>mapGain(img,meta,band,x,y)};
 }
 function preview(c,map,uniform=false,run=null){
   const rx=c.receiver,rt=route(rx),f=c.radio.frequency_ghz;
   // Draw several samples per map cell. Imported runs keep their own time grid.
   const step=rx.type==='uav' ? 0.2 : 0.4;
   const grid=Math.min(3500,Math.max(512,Math.ceil(rt.length/step)));
   // Include each station's closest approach. A narrow peak or an exact
   // overlap with the receiver can otherwise fall between preview points.
   const closest=run?[]:c.base_stations.map(({position_m:b})=>{
     let best=Infinity,t=0;
     for(let i=1;i<rx.waypoints_m.length;i++){
       const a=rx.waypoints_m[i-1],end=rx.waypoints_m[i];
       const dx=end[0]-a[0],dy=end[1]-a[1],dz=end[2]-a[2];
       const u=limit(((b[0]-a[0])*dx+(b[1]-a[1])*dy+(b[2]-a[2])*dz)/(dx*dx+dy*dy+dz*dz));
       const d=Math.hypot(a[0]+u*dx-b[0],a[1]+u*dy-b[1],a[2]+u*dz-b[2]);
       if(d<best){best=d;t=(rt.dist[i-1]+u*(rt.dist[i]-rt.dist[i-1]))/rx.speed_m_s;}
     }
     return t;
   });
   // Show all bends, even if they fall between regular preview points.
   const times=run ? Array.from({length:rt.count},(_,i)=>i*rt.dt) :
    [...new Set([...Array.from({length:grid+1},(_,i)=>i*rt.duration/grid),...rt.dist.map(s=>s/rx.speed_m_s),...closest])].sort((a,b)=>a-b);
   const points=run?[]:times.map(t=>rt.at(t).p);
   const lines=c.base_stations.map(({position_m:b},i)=>{
     const colour=byIndex(i),key=stationKey(b,map.meta);
     if(run)return {i,colour,key,source:'Sionna run',values:run[i],read:(_,t)=>run[i][Math.max(0,Math.min(rt.count-1,Math.round(t/rt.dt)))]};
     const ref=!uniform&&recorded(map,key,rx,f,points);
     if(ref){
       const values=points.map(ref.read);
       if(values.some(Number.isFinite))return {i,colour,key,...ref,values};
     }
     const read=p=>freeSpace(p,b,f);
     return {i,colour,key,source:'Free space',estimate:true,read,values:points.map(read)};
   });
   return {rt,times,lines};
 }
 // Large runs can contain 1.6 million values. Thin only the SVG paths, keeping
 // the original samples for the readout, all gaps and local extrema per bucket.
 function* displayIndices(values){
   const width=Math.ceil(values.length/1200);
   if(width<=3){for(let i=0;i<values.length;i++)yield i;return;}
   let i=0;
   while(i<values.length){
     if(values[i]===null){
       yield i;
       while(i<values.length&&values[i]===null)i++;
       continue;
     }
     let start=i,lo=i,hi=i;
     while(i<values.length&&i<start+width&&values[i]!==null){
       if(values[i]<values[lo])lo=i;
       if(values[i]>values[hi])hi=i;
       i++;
     }
     yield* new Set([start,Math.min(lo,hi),Math.max(lo,hi),i-1]);
   }
 }
 const canonical=o=>JSON.stringify(o,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
   Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 function readRun(c,meta,csv){
   if(canonical(c)!==canonical(meta.config))throw Error('This run uses a different configuration. Load the results of the current city ZIP.');
   if(!meta.versions?.['sionna-rt'])throw Error('This metadata does not identify a Sionna RT run.');
   const rt=route(c.receiver),b=c.base_stations,values=b.map(()=>new Array(rt.count));
   let n=0,start=csv.indexOf('\n')+1;
   if(!start||csv.slice(0,start).trim()!=='receiver,x_m,y_m,z_m,base_station,path_gain_db,received_power_dbm,best_station')throw Error('Unexpected summary.csv columns.');
   while(start<csv.length){
     let end=csv.indexOf('\n',start);if(end<0)end=csv.length;
     const row=csv.slice(start,end).trim();start=end+1;
     if(!row)continue;
     const fields=row.split(','),i=Math.floor(n/b.length),j=n%b.length;
     if(fields.length!==8||i>=rt.count||Number(fields[0])!==i+1||fields[4]!==b[j].name)throw Error('Station names or sample indices do not match the route.');
     const p=rt.at(i*rt.dt).p;
     if(p.some((v,k)=>fields[k+1]===''||!Number.isFinite(+fields[k+1])||Math.abs(v-Number(fields[k+1]))>.00501))throw Error('Receiver positions differ from this route.');
     const g=fields[5]===''?null:Number(fields[5]);
     if(g!==null&&!Number.isFinite(g))throw Error('Invalid path gain in summary.csv.');
     values[j][i]=g;n++;
   }
   if(n!==b.length*rt.count)throw Error('Incomplete results. Expected '+rt.count+' positions for each of '+b.length+' stations.');
   return values;
 }
 async function loadRun(c,files){
   const pick=name=>Array.from(files).find(f=>f.name===name);
   const a=pick('metadata.json'),b=pick('summary.csv');
   if(!a||!b)throw Error('Select metadata.json and summary.csv together from one run.');
   if(a.size>10000000||b.size>192000000)throw Error('These files are too large for the route viewer.');
   const meta=JSON.parse(await a.text()),buf=await b.arrayBuffer();
   if(!crypto.subtle)throw Error('Open this file locally or over HTTPS to verify the run.');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('');
   if(digest!==meta.files_sha256?.['summary.csv'])throw Error('The CSV does not match the checksum in metadata.json.');
   return readRun(c,meta,new TextDecoder().decode(buf));
 }
 function create(){
   const box=document.getElementById('groute'),$=k=>document.getElementById('gr'+k),plot=$('svg'),seek=$('seek');
   const number=(x,k=1)=>String(+x.toFixed(k)).replace('-','−');
   let state=null,cfg=null,map=null,useFree=false,run=null,signature='',pathKey='',solo=-1,time=0;
   let playing=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   let last=-1,x,y,legend=[],runKey='';
   function axes(){
     const {rt,lines,times}=state,active=lines.filter(q=>solo<0||solo===q.i);
     let lo=Infinity,hi=-Infinity;
     for(const q of active)for(const g of q.values)if(Number.isFinite(g)){lo=Math.min(lo,g);hi=Math.max(hi,g);}
     const has=Number.isFinite(lo);
     if(!has){lo=-120;hi=-80;}
     const d=Math.max(.1,(hi-lo)*.09);lo-=d;hi+=d;
     const start=47,end=333,top=12,bot=136;
     x=t=>start+limit(t/rt.duration)*(end-start);
     y=g=>top+(hi-g)/(hi-lo)*(bot-top);
     let grid='',paths='',dots='';
     for(let j=0;j<=4;j++){
       const g=hi-j*(hi-lo)/4,v=y(g),t=rt.duration*j/4,u=x(t);
       const tx=t>9999?Number(t.toPrecision(3)).toExponential(1):number(t,rt.duration<.1?5:rt.duration<10?2:1);
       grid+='<path stroke="#dee5ed" d="M'+start+' '+v+'H'+end+' M'+u+' '+top+'V'+bot+'"/>'+
        '<text x="41" y="'+(v+3.6)+'" text-anchor="end">'+number(g,hi-lo<1?2:hi-lo<18?1:0)+'</text>'+
        '<text x="'+u+'" y="154" text-anchor="'+(j===4?'end':j===0?'start':'middle')+'">'+tx+'</text>';
     }
     if(rt.count<=180)grid+='<path stroke="#93a3b8" d="'+Array.from({length:rt.count},(_,i)=>'M'+x(i*rt.dt).toFixed(2)+' 137v4').join('')+'"/>';
     for(const q of active){
       let path='',pen=false,isolated='';
       for(const i of displayIndices(q.values)){
         const g=q.values[i];if(g===null){pen=false;continue;}
         const sx=x(times[i]).toFixed(2),sy=y(g).toFixed(2);
         if(!pen&&!Number.isFinite(q.values[i+1]))isolated+='<circle cx="'+sx+'" cy="'+sy+'" r="2.4" fill="'+q.colour+'"/>';
         path+=(pen?'L':'M')+sx+' '+sy;pen=true;
       }
       paths+='<path data-bs="'+(q.i+1)+'" d="'+path+'" stroke="'+q.colour+'" stroke-width="2.3" stroke-linejoin="round" fill="none" '+(q.estimate?'stroke-dasharray="5 3"':'')+'/>'+isolated;
       dots+='<circle id="grdot'+q.i+'" r="4.5" fill="'+q.colour+'" stroke="white" stroke-width="1.6"/>';
     }
     plot.setAttribute('viewBox','0 0 344 178');
     plot.innerHTML='<g font-size="11" fill="#485a75">'+grid+'<text x="191" y="174" text-anchor="middle" font-weight="600">Time (s)</text></g>'+
       paths+'<path id="grcursor" stroke="#334763" stroke-width="1.2" stroke-dasharray="3 2"/>'+dots+
       (has?'':'<text x="190" y="78" text-anchor="middle" fill="#44546c" font-size="13">No valid path at these samples</text>');
     plot.setAttribute('aria-label','Path gain in dB over time for '+active.map(q=>'BS '+(q.i+1)+' '+q.source).join(', '));
     $('list').innerHTML=lines.map(q=>'<button type="button" data-series="'+q.i+'" aria-pressed="'+(solo===q.i)+'" title="Focus BS '+(q.i+1)+' or show all" style="--bs:'+q.colour+'">'+
       '<i class="'+(q.estimate?'estimate':'')+'"></i><b>BS '+(q.i+1)+'</b><span>'+q.source+'</span><strong>—</strong></button>').join('');
     legend=[...$('list').children];$('all').hidden=solo<0;
     $('count').textContent=lines.length+' station'+(lines.length===1?'':'s');
     const n=lines.filter(q=>q.estimate).length;
     const sameLocation=new Set(cfg.base_stations.map(b=>b.position_m.join(','))).size<lines.length;
     $('note').textContent=(run?'Sionna RT results from your run. Gaps indicate missing paths.':
       (n<lines.length?'Solid lines interpolate stored '+(cfg.receiver.type==='uav'?'UAV corridor samples':'street map values')+' in dB. ':'')+
       (n?'Dashed lines estimate free-space gain without buildings or antenna patterns. ':'')+
       (n&&n<lines.length?'Select Free space to compare all stations under one model.':''))+
       (sameLocation?' Stations at the same position may overlap. Select a station to isolate its curve.':'');
     $('info').textContent=cfg.radio.frequency_ghz+' GHz · '+rt.count.toLocaleString('en')+' samples · '+rt.dt+' s step';
     $('model').hidden=!!run;$('exit').hidden=!run;
     $('auto').setAttribute('aria-pressed',String(!useFree));$('free').setAttribute('aria-pressed',String(useFree));
     head(true);
   }
   function head(force=false){
     if(!state)return;
     const {rt,lines}=state;
     const i=Math.min(rt.count-1,Math.round(time/rt.dt)),t=run?i*rt.dt:time;
     if(!force&&Math.abs(last-t)<Math.min(.05,rt.duration/150))return;last=t;
     const p=rt.at(t).p;
     $('cursor').setAttribute('d','M'+x(t)+' 8V140');
     lines.forEach(q=>{
       const g=q.read(p,t),dot=$('dot'+q.i);
       if(dot){
         dot.setAttribute('cx',g===null?-10:x(t));
         dot.setAttribute('cy',g===null?-10:y(g));
       }
       legend[q.i].querySelector('strong').textContent=g===null?'No data':number(g,2)+' dB';
     });
     $('now').textContent=number(t,rt.duration<.1?5:2)+' / '+number(rt.duration,rt.duration<.1?5:2)+' s';
     $('velocity').textContent=cfg.receiver.speed_m_s+' m/s · '+number(3.6*cfg.receiver.speed_m_s,2)+' km/h';
     seek.value=Math.round(time/rt.duration*10000);
     seek.setAttribute('aria-valuetext',$('now').textContent);
     $('play').textContent=playing?'Pause':'Play';
   }
   function rebuild(){
     state=preview(cfg,map,useFree,run);axes();
   }
   function askForMaps(){
     const snapshot=map;
     for(const {position_m:b} of cfg.base_stations){
       const k=stationKey(b,map.meta);
       if(!k)continue;
       const uav=cfg.receiver.type==='uav';
       if(uav&&(!map.meta.uav||k!=='roof'||!map.rays||map.ur?.[k]))continue;
       if(!uav&&(!map.tex||map.px?.[k]))continue;
       const id=(uav?'u':'p')+k,requests=(map.requests??=new Set());
       if(requests.has(id))continue;requests.add(id);
       const job=uav?map.rays(k).then(a=>{(snapshot.ur??={})[k]=a}):map.tex(k);
       job.then(()=>{if(map===snapshot&&state&&!useFree&&!run)rebuild();},
        ()=>{if(map===snapshot&&state)$('feedback').textContent='City data unavailable. The free-space estimate is still available.';});
     }
   }
   function update(c,m,issue){
     const rx=c.receiver;
     box.hidden=true;state=null;
     if(issue||rx.mode!=='route'||rx.waypoints_m.length<2)return;
     const key=canonical([c.scene,rx.waypoints_m]);
     if(key!==pathKey){time=0;pathKey=key;}
     if(!cfg||canonical(cfg.base_stations.map(s=>s.position_m))!==canonical(c.base_stations.map(s=>s.position_m)))solo=-1;
     signature=canonical(c);
     if(run&&runKey!==signature){run=null;$('feedback').textContent='Settings changed. Showing the preview again.';}
     else if(!run)$('feedback').textContent='';
     cfg=c;map=m;
     const rt=route(rx);
     time=limit(time/(this.duration||rt.duration))*rt.duration;
     this.duration=rt.duration;
     box.hidden=false;rebuild();askForMaps();
   }
   function tick(dt){
     if(!state)return null;
     // Ignore a first frame timestamp that predates initialization.
     if(playing)time=(time+Math.max(0,dt)*Number($('rate').value))%state.rt.duration;
     head();
     const t=run?Math.min(state.rt.count-1,Math.round(time/state.rt.dt))*state.rt.dt:time;
     return state.rt.at(t);
   }
   function jump(fraction){if(!state)return;playing=false;time=limit(fraction)*state.rt.duration;head(true);}
   seek.oninput=()=>jump(+seek.value/10000);
   plot.onclick=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(plot.getScreenCTM().inverse());jump((p.x-47)/286);};
   $('play').onclick=()=>{playing=!playing;head(true);};
   $('list').onclick=e=>{
     const b=e.target.closest('[data-series]');if(!b||!state)return;
     const i=Number(b.dataset.series);solo=solo===i?-1:i;axes();legend[i].focus({preventScroll:true});
   };
   $('all').onclick=()=>{solo=-1;axes()};
   $('auto').onclick=()=>{useFree=false;rebuild()};
   $('free').onclick=()=>{useFree=true;rebuild()};
   $('exit').onclick=()=>{run=null;$('feedback').textContent='';rebuild()};
   $('files').onchange=async e=>{
     const files=Array.from(e.target.files),key=signature;e.target.value='';
     if(!files.length||!state)return;
     $('feedback').textContent='Checking the configuration and file checksum…';
     try{
       const values=await loadRun(cfg,files);
       if(!state||key!==signature)throw Error('The configuration changed. Please reselect matching results.');
       run=values;runKey=key;solo=-1;rebuild();
       $('feedback').textContent='Loaded matching results for '+values.length+' station'+(values.length>1?'s':'')+'.';
     }catch(err){$('feedback').textContent=err.message;}
   };
   window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',e=>{if(e.matches){playing=false;head(true)}});
   return {update,tick,get playing(){return playing;}};
 }
 return {route,stationKey,freeSpace,mapGain,preview,create,byIndex,readRun,loadRun};
})();
