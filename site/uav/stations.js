// Shared station editor for the 3D flight planner and the lightweight UAV page.
// Each echo is monostatic. The upstream simulator accepts one antenna position.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const limit = 16, axes = ['x','y','z'];
  const reference = window.DT_UAV.files['generator/config/etoile.yaml'];
  const roof = axes.map(a => Number(reference.match(new RegExp('^bs_position_'+a+': (.*)$','m'))[1]));
  const near = (a,b,tol) => a.every((v,i) => Math.abs(v-b[i]) < tol);
  const label = i => 'BS '+(i+1);
  const folder = i => 'BS-'+String(i+1).padStart(2,'0');
  const json = obj => JSON.stringify(obj,null,2)+'\n';

  function editor({map=false,changed,placement}) {
    let points=[roof.slice()], active=0, city='etoile', target=null;
    const add=$('u-bs-add'), move=$('u-bs-move'), remove=$('u-bs-remove'), confirm=$('u-bs-confirm');
    const tabs=$('u-bs-tabs'), message=$('u-bs-hint'), compare=$('u-bs-echo');
    const inputs=axes.map(a=>$('u-bs-'+a));
    const kit=$(map?'u-kit':'kit'), yaml=$(map?'u-yaml':'yaml-save');
    const available=()=>!map || !!window.dtMap?.stations()?.length;
    const current=()=>points[active];
    const name=()=>label(active);
    const isDefault=p=>city==='etoile' && near(p,roof,1e-5);
    const status=()=>target===null
      ? (points.length===1 ? 'Edit the position in metres or add a station.' : 'Select a station to preview its echo. The ZIP includes all '+points.length+' stations.')
      : (map ? 'Click a roof or a street, or confirm the coordinates. Esc cancels.' : 'Enter the new station coordinates, then confirm.');
    function notice(text, error=false) {
      message.textContent=text;
      message.setAttribute('data-error',String(error));
    }
    function paint(){
      const busy=target!==null, adding=target==='new', ready=available();
      tabs.innerHTML=points.map((p,i)=>'<button type="button" data-bs="'+i+'" aria-pressed="'+(active===i)+'" aria-label="Preview '+label(i)+'">'+label(i)+'</button>').join('');
      compare.innerHTML=points.map((p,i)=>'<option value="'+i+'">'+label(i)+'</option>').join('');
      compare.value=String(active);
      compare.disabled=busy||points.length===1;
      $('u-bs-total').textContent=points.length+' / '+limit;
      add.textContent=busy?'Cancel':'+ Add a base station';
      add.setAttribute('aria-pressed',String(busy));
      add.disabled=!ready||(!busy&&points.length>=limit);
      move.hidden=!map||busy;
      move.disabled=!ready;
      remove.hidden=busy||points.length===1;
      remove.disabled=!ready;
      confirm.hidden=!busy;
      confirm.textContent=adding?'Add at coordinates':'Confirm move';
      kit.disabled=yaml.disabled=busy||!ready;
      let p=current();
      if(adding){
        const street=window.dtMap?.street?.() || [90,-62,8];
        p=street.slice();
        while(points.some(q=>near(q,p,.001))) p[0]+=10;
      }
      $('u-bs-edit').textContent=adding?'New '+label(points.length):name()+(isDefault(p)?' · Étoile rooftop':'');
      inputs.forEach((el,i)=>{ el.value=String(+p[i].toFixed(3)); el.disabled=!ready; });
      notice(ready?status():'Loading base stations…');
    }
    function pull(nextCity){
      const incoming=map?window.dtMap?.stations():null;
      if(!incoming?.length) return;
      if(city!==nextCity){active=0;target=null;}
      city=nextCity;
      points=incoming.map(p=>isDefault(p)?roof.slice():p.slice(0,3));
      active=Math.min(active,points.length-1);
      paint();
    }
    function arm(next){
      target=next;
      paint();
      placement?.(target);
    }
    function choose(i){
      if(!Number.isInteger(i)||!points[i])return;
      if(target!==null)arm(null);
      if(i===active)return;
      active=i;
      paint();
      changed();
    }
    function commit(i,p){
      if(!available())return;
      if(p){
        if(!p.every(Number.isFinite)||p[2]<1||p[2]>300){
          notice('Enter valid coordinates and a height from 1 to 300 m.',true);return;
        }
        if(points.some((q,j)=>i!==j&&near(q,p,.0005))){
          notice('A station already occupies this position. Choose another point.',true);return;
        }
        if(i>=limit)return;
      }else if(points.length===1||!points[i])return;
      if(map)window.dtMap.editStation(i,p);
      if(p)points[i]=p.slice();
      else points.splice(i,1);
      active=Math.min(i,points.length-1);
      target=null;
      paint();
      placement?.(null);
      changed();
    }
    function apply(field){
      const i=target==='new'?points.length:active;
      const p=inputs.map((el,k)=>field&&el!==field?current()[k]:el.valueAsNumber);
      if(!p.every(Number.isFinite)||p[2]<1||p[2]>300||points.some((q,j)=>i!==j&&near(q,p,.0005))){
        if(field)field.value=String(+current()[inputs.indexOf(field)].toFixed(3));
        notice('Use a distinct station position with a height from 1 to 300 m.',true);
        return;
      }
      commit(i,p);
    }
    add.onclick=()=>arm(target===null?'new':null);
    move.onclick=()=>arm(active);
    remove.onclick=()=>commit(active,null);
    confirm.onclick=()=>apply();
    tabs.onclick=e=>{if(e.target.dataset.bs!=null)choose(Number(e.target.dataset.bs));};
    compare.onchange=e=>{e.stopPropagation();choose(Number(e.target.value));};
    inputs.forEach(el=>{
      el.onchange=e=>{e.stopPropagation();if(target===null)apply(el);};
      el.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();if(target!==null)apply();else el.blur();}
      };
    });
    function cancel(){if(target!==null)arm(null);}
    document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel();});
    paint();
    return {
      get list(){return points;}, get index(){return active;}, get pending(){return target!==null;},
      current, name, choose, pull, cancel, status,
      reset(){points=[roof.slice()];active=0;target=null;paint();},
      place(p){if(target!==null)commit(target==='new'?points.length:target,p.map(v=>Math.round(v*10)/10));}
    };
  }

  function atStation(data,point,index,total){
    const original=data.run.scene==='sionna.rt.scene.etoile'&&near(point,roof,1e-5);
    let text=data.text;
    // Keep the original full precision and paths for the reference experiment.
    if(!original){
      for(const [i,a] of axes.entries()){
        text=text.replace(new RegExp('^bs_position_'+a+': .*$', 'm'),'bs_position_'+a+': '+point[i]);
      }
      text=text.replace(/^scene_tx_name: .*$/m,'scene_tx_name: deeptelecom_bs_'+(index+1));
    }
    // The same axis across stations includes approaching and receding flights.
    const wideBand=!original||total>1;
    if(wideBand)text=text.replace(/^doppler_plot_max_hz: .*$/m,'doppler_plot_max_hz: 3200');
    const run=original&&total===1?data.run:{...data.run,station_id:folder(index),bs_position_m:point.slice()};
    return {...data,text,run,wideBand,name:data.name+(total>1?'_'+folder(index):'')};
  }

  // Each subfolder remains an ordinary, independently runnable upstream job.
  function packageZip(base,stations,csv){
    const rows=csv(base), files=[], multiple=stations.list.length>1;
    const runs=stations.list.map((p,i)=>{
      const d=atStation(base,p,i,stations.list.length);
      const prefix=multiple?folder(i)+'/':'';
      const contents=[['scenario.yaml',d.text],['run.json',json(d.run)],['positions.csv',rows],...Object.entries(window.DT_UAV.files)];
      if(d.mats)contents.push(['materials.json',json(d.mats)]);
      for(const [path,body] of contents)files.push([prefix+path,body]);
      return {id:folder(i),position_m:p.slice(),scenario:prefix+'scenario.yaml'};
    });
    if(multiple){
      files.push(['stations.json',json({scene:base.run.scene,mode:'independent_monostatic',preview_station:folder(stations.index),stations:runs})]);
      const dirs=runs.map(r=>r.id).join(' ');
      files.push(['run.sh',`#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
mode=\${1:-smoke}
case "$mode" in motion|smoke|full) ;; *) echo 'Use motion, smoke or full.' >&2; exit 2 ;; esac
for station in ${dirs}; do
  echo "Running $station ($mode)"
  bash "$station/run.sh" "$mode"
  if [[ "$mode" != motion && -z "\${DEEPTELECOM_PYTHON:-}" && -x "$PWD/$station/generator/.conda-env/bin/python" ]]; then
    export DEEPTELECOM_PYTHON="$PWD/$station/generator/.conda-env/bin/python"
  fi
done
`]);
      files.push(['check_motion.py',`"""Verify all stations against their common flight without running ray tracing."""
import subprocess, sys
from pathlib import Path
root = Path(__file__).resolve().parent
for station in "${dirs}".split():
    print(station, flush=True)
    subprocess.run([sys.executable, "check_motion.py"], cwd=root / station, check=True)
`]);
      files.push(['README.txt',`DeepTelecom | UAV micro-Doppler | ${runs.length} stations

Each BS folder runs a separate monostatic echo for the same UAV flight,
class, sample index and random seed. Each station transmits and receives
at its own position. The runs do not combine signals between stations.
stations.json records the positions in metres and the selected preview.

Run these commands in this folder to process all stations in order.
  python3 check_motion.py   Verify the flight with NumPy, without a GPU
  bash run.sh smoke         Check the GPU with eight snapshots per station
  bash run.sh full          Generate 2,048 snapshots per station

Each station writes its results to its own outputs/ folder. To run only one
station, open that station's folder and use the same commands. See that
folder's README.txt for Linux, NVIDIA GPU and environment requirements.
`]);
    }
    return window.dtZip(files);
  }
  window.dtUavStations={editor,atStation,packageZip};
})();
