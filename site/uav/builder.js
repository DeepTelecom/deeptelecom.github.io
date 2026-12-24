(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const classes = {
    level_v0:        ['level', '000007', 'Level hover', 0],
    pitch30_v10:     ['p30', '011252', '30° pitch', 10],
    pitch45_v10:     ['p45', '022488', '45° pitch', 10],
    single_blade_v0: ['blade', '033705', 'Isolated blade', 0]
  };
  const bundle = window.DT_UAV;
  const n = 2048;
  const number = (x,digits=3) => x.toFixed(digits).replace('-','−');
  let base, selected, points, player, pointsControl, stations;
  const tools=window.dtUavStations;
  const echoView=window.dtEchoView?.({querySelector:selector=>
    selector==='#u-spec' ? $('echo') : document.querySelector(selector)});
  function preset(cid, model, frequency, density) {
    if (!Object.hasOwn(classes,cid) || !['linear','etoile_bezier'].includes(model)
        || !['3.5','10','28'].includes(frequency) || !/^(?:[1-9]|1[0-9]|20)$/.test(density)) {
      throw Error('Unsupported preset');
    }
    const blade = cid === 'single_blade_v0';
    // For the isolated-blade baseline, the upstream solver ignores points_per_blade.
    if (blade) density = '1';
    const text = bundle.files['generator/config/etoile.yaml']
      .replace(/^carrier_frequency_hz: .*$/m,'carrier_frequency_hz: '+(frequency==='3.5'?'3.5':frequency+'.0')+'e9')
      .replace(/^body_trajectory_model: .*$/m,'body_trajectory_model: '+model)
      .replace(/^points_per_blade: .*$/m,'points_per_blade: '+density);
    const bytes = Uint8Array.from(atob(bundle.motion[cid+'/'+model]),c=>c.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    const xyz = Array.from({length:n},(_,i)=>[0,1,2].map(j=>
      data.getFloat32((data.byteLength===12?0:i*12)+j*4,true)));
    const run = {class_id:cid,sample_index:0,scene:'sionna.rt.scene.etoile',sionna_rt:'2.0.1',
      carrier_frequency_hz:Number(frequency)*1e9,trajectory:model,scatterers:blade?1:1+8*Number(density),
      upstream:bundle.repo,revision:bundle.revision,source_sha256:bundle.hashes};
    const name = 'DeepTelecom_'+cid+'_'+(model==='linear'?'linear':'bezier')+'_'+frequency+'GHz_'+run.scatterers+'pts';
    return {run,xyz,text,name,cid,freq:Number(frequency),density:Number(density)};
  }
  const csv = data => 'snapshot_index,time_s,x_m,y_m,z_m\n' + data.xyz
    .map((p,i)=>[i,(i/20000).toFixed(5),...p].join(',')).join('\n')+'\n';
  function plot(data) {
    const start = data.xyz[0], rel = data.xyz.map(p=>[p[0]-start[0],p[1]-start[1]]);
    const extent = d => Math.max(0.1,Math.ceil(Math.max(...rel.map(p=>Math.abs(p[d])))*10)/10);
    const xm = extent(0), ym = extent(1);
    const map = (x,y) => [(63+438*x/xm).toFixed(2),(86-57*y/ym).toFixed(2)];
    const ticks=[];
    for(let i=0;i<=4;i++){
      let x=map(xm*i/4,0)[0];
      ticks.push('<path d="M'+x+' 22 V145"/><text x="'+x+'" y="166" text-anchor="middle">'+number(xm*i/4,3)+'</text>');
    }
    for(const i of [-1,0,1]){
      const y=Number(map(0,i*ym)[1]);
      ticks.push('<path d="M63 '+y+' H506"/><text x="52" y="'+(y+5)+'" text-anchor="end">'+number(i*ym,1)+'</text>');
    }
    $('grid').innerHTML='<g fill="#bdc9df" stroke="#384b69" stroke-width="1" font-size="14">'+
      ticks.join('')+'<text x="6" y="13">ΔY (m)</text><text x="458" y="13">ΔX (m)</text></g>';
    $('grid').querySelectorAll('text').forEach(t=>t.setAttribute('stroke','none'));
    points=rel.map(p=>map(...p).join(' '));
    $('track').setAttribute('d','M'+points.join(' L'));
    $('origin').setAttribute('cx',63);
    $('origin').setAttribute('cy',86);
    if(player) player.refresh();
    else scrub();
  }
  function scrub(){
    const i = Number($('time').value);
    const p = selected.xyz[i];
    echoView?.draw(i/(n-1));
    $('covered').setAttribute('d','M'+points.slice(0,i+1).join(' L'));
    $('cursor').setAttribute('transform','translate('+points[i]+')');
    $('clock').textContent=(i/20).toFixed(2)+' ms';
    $('step').textContent='Snapshot '+i.toLocaleString('en-US')+' / 2,047';
    ['x','y','z'].forEach((k,j)=>$(k).textContent=number(p[j])+' m');
  }
  function update(){
    const cid=$('condition').value,model=$('model').value;
    const [pic,id,title,speed]=classes[cid];
    const blade=cid==='single_blade_v0';
    const density = pointsControl.sync(blade,model);
    base=preset(cid,model,$('freq').value,density);
    const count=stations.list.length;
    selected=tools.atStation(base,stations.current(),stations.index,count);
    $('u-bs').textContent=stations.name()+' of '+count;
    $('yaml-save').textContent=count===1?'Save YAML':'Save '+stations.name()+' YAML';
    $('kit').textContent=count===1?'Download run package ↓':'Download all '+count+' stations ↓';
    const pathLabel = !speed ? title : model==='linear' ? 'Straight line' : 'Cubic Bézier';
    $('pilotA').setAttribute('aria-pressed',String(model==='etoile_bezier'));
    $('pilotB').setAttribute('aria-pressed',String(model==='linear'));
    $('pilot-note').textContent=pathLabel+' · '+selected.freq+' GHz · '+(speed?title+' · ':'')+selected.run.scatterers+(blade?' point':' points');
    $('echo-description').textContent=pathLabel+' · '+selected.freq+' GHz · '+(blade?'one blade tip':selected.run.scatterers+' scattering points')+'. Free-space line-of-sight preview.';
    if (echoView) {
      echoView.load(selected,stations.current(),null);
      $('echo').setAttribute('aria-label','Micro-Doppler echo from '+stations.name());
    }
    $('count').textContent=selected.run.scatterers;
    $('trajectory-label').textContent=speed?'Trajectory':'Starting position';
    $('model').options[0].textContent=speed?'Étoile · cubic Bézier':'Seeded point on the Étoile corridor';
    $('model').options[1].textContent=speed?'Straight line · +X':'Configured linear start';
    $('config-note').textContent=$('freq').value==='28' ?
      (blade?'One rotating blade tip with a fixed centre.':'One body and four rotors with two blades each.') :
      'Experimental carrier. The released examples use 28 GHz.';
    $('motion-note').textContent=speed?'Body displacement over 102.4 ms, relative to the first snapshot.':
      'The centre remains fixed. Rotation can still produce a micro-Doppler return.';
    $('example').src='../img/'+pic+'.webp';
    $('example').alt='Published synthetic spectrogram for '+title;
    $('example-id').textContent='DTUAV-V1-'+id+' · '+title;
    $('yaml').textContent=selected.text;
    $('run-label').textContent='The launcher selects '+cid+' at index 0. The full run uses one sample at stride 1.';
    $('status').textContent=count===1?'Includes the Python source, YAML, class selection, motion trace and launcher.':
      'One independent run per station. The YAML preview shows '+stations.name()+'.';
    $('kit').disabled=stations.pending;
    plot(selected);
  }
  function save(name,blob){
    window.dtSave(name,blob).then(n=>$('status').textContent='Download requested · '+n,e=>$('status').textContent=e.message||'Could not create the download. Try again.');
  }
  try{
    if (!bundle || typeof window.dtZip!=='function') throw Error('Missing UAV package');
    stations=tools.editor({changed:update});
    $('options').addEventListener('submit',e=>e.preventDefault());
    $('options').addEventListener('change',update);
    pointsControl = window.dtBladeDensity($('density'), $('blade-status'));
    $('options').addEventListener('reset',()=>setTimeout(()=>{pointsControl.reset();stations.reset();update()},0));
    if (window.dtSamplePlayer) {
      const button = $('motion-play');
      player = window.dtSamplePlayer({button, slider:$('time'), views:[$('chart'),$('echo-wrap')], render:scrub});
      button.hidden = false;
    } else $('time').addEventListener('input',scrub);
    $('kit').onclick=()=>{
      if(stations.pending)return;
      const suffix=stations.list.length>1?'_'+stations.list.length+'BS':'';
      save(base.name+suffix+'.zip',tools.packageZip(base,stations,csv));
    };
    $('yaml-save').onclick=()=>save(selected.name+'.yaml',new Blob([selected.text],{type:'application/yaml'}));
    $('csv-save').onclick=()=>save(selected.name+'-positions.csv',new Blob([csv(selected)],{type:'text/csv'}));
    const loadFlight = model => { $('model').value=model; update(); };
    $('reference').onclick=()=>{
      $('condition').value='pitch30_v10';
      $('freq').value='28';
      pointsControl.reset();
      update();
    };
    $('pilotA').onclick=()=>loadFlight('etoile_bezier');
    $('pilotB').onclick=()=>loadFlight('linear');
    const requested = new URLSearchParams(location.search).get('condition');
    if(Object.hasOwn(classes,requested)) $('condition').value=requested;
    const mode=new URLSearchParams(location.search).get('case');
    if(mode==='linear'||mode==='bezier') {
      $('model').value=mode==='linear'?'linear':'etoile_bezier';
      $('reference').onclick();
    }
    else update();
    if (location.protocol==='file:' && typeof document.querySelectorAll==='function') {
      for(const link of document.querySelectorAll('a[href^="../index.html#"]')){
        link.href='../../Open-DeepTelecom.html'+link.hash;
      }
    }
  } catch(e) {
    console.error(e);$('error').hidden=false;
    ['kit','yaml-save','csv-save'].forEach(id=>$(id).disabled=true);
  }
})();
