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
  let selected, points;
  function preset(cid, model, frequency, density) {
    if (!Object.hasOwn(classes,cid) || !['linear','etoile_bezier'].includes(model)
        || !['3.5','10','28'].includes(frequency) || !['3','5'].includes(density)) {
      throw Error('Unsupported preset');
    }
    const blade = cid === 'single_blade_v0';
    // For the isolated-blade baseline, the upstream solver ignores points_per_blade.
    if (blade) density = '3';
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
    return {run,xyz,text,name};
  }
  const csv = data => 'snapshot_index,time_s,x_m,y_m,z_m\n' + data.xyz
    .map((p,i)=>[i,(i/20000).toFixed(5),...p].join(',')).join('\n')+'\n';
  function packageZip(data){
    return window.dtZip([
      ['scenario.yaml',data.text],['run.json',JSON.stringify(data.run,null,2)+'\n'],
      ['positions.csv',csv(data)],...Object.entries(bundle.files)
    ]);
  }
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
    scrub();
  }
  function scrub(){
    const i = Number($('time').value);
    const p = selected.xyz[i];
    $('covered').setAttribute('d','M'+points.slice(0,i+1).join(' L'));
    $('cursor').setAttribute('transform','translate('+points[i]+')');
    $('clock').textContent=(i/20).toFixed(2)+' ms';
    $('step').textContent='Snapshot '+(i+1).toLocaleString('en-US')+' / 2,048';
    ['x','y','z'].forEach((k,j)=>$(k).textContent=number(p[j])+' m');
  }
  function update(){
    const cid=$('condition').value,model=$('model').value;
    const [pic,id,title,speed]=classes[cid];
    const blade=cid==='single_blade_v0';
    $('density').disabled=blade;
    const single=$('density').querySelector('option[value="1"]');
    if (blade && !single) $('density').add(new Option('1 tip','1'));
    if (blade) $('density').value='1';
    else if (single) {single.remove();$('density').value='3'}
    selected=preset(cid,model,$('freq').value,blade?'3':$('density').value);
    const test = cid==='pitch30_v10' && $('freq').value==='28' && $('density').value==='3';
    $('pilotA').setAttribute('aria-pressed',String(test && model==='etoile_bezier'));
    $('pilotB').setAttribute('aria-pressed',String(test && model==='linear'));
    $('pilot-note').textContent=test ? '28 GHz · 30° pitch · 10 m/s · 25 points' : 'Custom settings. Select A or B to load a test flight.';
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
    $('status').textContent='Includes the Python source, YAML, class selection, motion trace and launcher.';
    $('kit').disabled=false;
    plot(selected);
  }
  function save(name,blob){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    $('status').textContent='Download requested · '+name;
  }
  try{
    if (!bundle || typeof window.dtZip!=='function') throw Error('Missing UAV package');
    $('options').addEventListener('submit',e=>e.preventDefault());
    $('options').addEventListener('change',update);
    $('options').addEventListener('reset',()=>setTimeout(()=>{$('time').value='2047';update()},0));
    $('time').addEventListener('input',scrub);
    $('kit').onclick=()=>save(selected.name+'.zip',packageZip(selected));
    $('yaml-save').onclick=()=>save(selected.name+'.yaml',new Blob([selected.text],{type:'application/yaml'}));
    $('csv-save').onclick=()=>save(selected.name+'-positions.csv',new Blob([csv(selected)],{type:'text/csv'}));
    const loadFlight = model => {
      $('condition').value='pitch30_v10';$('model').value=model;
      $('freq').value='28';$('density').value='3';$('time').value='2047';
      update();
    };
    $('pilotA').onclick=()=>loadFlight('etoile_bezier');
    $('pilotB').onclick=()=>loadFlight('linear');
    const requested = new URLSearchParams(location.search).get('condition');
    if(Object.hasOwn(classes,requested)) $('condition').value=requested;
    const mode=new URLSearchParams(location.search).get('case');
    if(mode==='linear'||mode==='bezier') loadFlight(mode==='linear'?'linear':'etoile_bezier');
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
