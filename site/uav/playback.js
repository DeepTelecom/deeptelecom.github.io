// Shared playback for route distance and the native 20 kHz export.
window.dtSamplePlayer = function ({button, slider, views, render}) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = Number(slider.max), stepMs=2, cycle=(last+1)*2+280, flight=false;
  const msPerSnapshot=1000/20000;
  const visible = new Set();
  const label = button.querySelector('span');
  let playing = !reduced.matches, elapsed = 0, previous = null, index = -1, raf = 0;
  let ready = false;
  function paint(i, force = false) {
    if (!force && i === index) return;
    index = i;
    const time = (i * msPerSnapshot).toFixed(2) + ' ms';
    slider.value = String(i);
    slider.setAttribute('aria-valuetext', flight ? (100*i/last).toFixed(1)+'% of route' : 'Snapshot ' + i + ', ' + time);
    render(i, time);
  }
  function tick(now) {
    if (previous !== null) elapsed = (elapsed + now - previous) % cycle;
    previous = now;
    paint(Math.min(last, Math.floor(elapsed / stepMs)));
    raf = requestAnimationFrame(tick);
  }
  function schedule() {
    const run = ready && playing && !document.hidden && visible.size > 0;
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; previous = null; }
    if (run && !raf) raf = requestAnimationFrame(tick);
    button.dataset.playing = String(playing);
    label.textContent = playing ? 'Pause' : 'Play';
  }
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) visible.add(e.target);
      else visible.delete(e.target);
    }
    schedule();
  });
  views.forEach(v => observer.observe(v));
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', e => {
    if (e.matches) { playing = false; schedule(); }
  });
  button.addEventListener('click', () => {
    playing = !playing;
    if (playing && index === last) { elapsed = 0; paint(0); }
    schedule();
  });
  slider.addEventListener('input', () => {
    playing = false;
    elapsed = Number(slider.value) * stepMs;
    paint(Number(slider.value), true);
    schedule();
  });
  return {
    get index(){return index;},
    get playing(){return playing;},
    seek(value) {
      playing=false;
      elapsed=Math.min(last,Math.max(0,Math.round(value)))*stepMs;
      paint(Math.round(elapsed/stepMs),true);
      schedule();
    },
    refresh(opts={}) {
      flight=!!opts.flight;
      last=flight?10000:2047;
      slider.max=String(last);
      stepMs=flight?opts.ms/last:2;
      cycle=(last+1)*stepMs+280;
      if (opts.start!=null) elapsed=stepMs*Math.round(last*opts.start);
      else if (playing || !ready) elapsed=0;
      ready = true;
      previous = null;
      paint(Math.min(last, Math.floor(elapsed / stepMs+1e-7)), true);
      schedule();
    }
  };
};

// The 3D drone, chart marker and echo share this playhead.
window.dtDisplacement = function (root, capture) {
  const get = selector => root.querySelector(selector);
  const svg=get('#u-chart'), time=get('#u-clock'), step=get('#u-step'), slider=get('#u-time');
  const dx=get('#u-dx'), dy=get('#u-dy'), echo=window.dtEchoView(root);
  const routeButton=get('#u-route'), sampleButton=get('#u-sample');
  let flight=null, live=true, requested=true, data, track, pose, active, lastPath='', lastRoute=0, lastSample=0;
  let positions, lengths, cursor, halo, covered, ring, X,Y;
  const number = v => (Math.abs(v)<.0005?0:v).toFixed(live?1:3).replace('-', '−') + ' m';
  const views=[get('#u-motion'),get('.uspec')];
  const panel=get('[data-v="generate"]');
  if(panel)views.push(panel);
  const player=window.dtSamplePlayer({
    button:get('#u-play'),slider,views,
    render(i, stamp) {
      const last=positions.length-1, ratio=i/(live?10000:2047), length=lengths[last];
      let a,b,p,distance;
      if(live){
        lastRoute=ratio;
        distance=ratio*length;
        let lo=0,hi=last;
        while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]<=distance)lo=mid;else hi=mid;}
        a=positions[lo];b=positions[hi];
        const f=(distance-lengths[lo])/Math.max(1e-10,lengths[hi]-lengths[lo]);
        p=a.map((v,k)=>v+(b[k]-v)*f);
        time.textContent=(ratio*flight.duration).toFixed(2)+' s';
        const idx=flight.legs.findIndex(end=>end>distance);
        const leg=(idx===-1?flight.legs.length:idx+1);
        step.textContent=leg+' / '+flight.legs.length+'  ·  '+(ratio*100).toFixed(1)+'%';
        if(active)active.setAttribute('fill',leg===flight.legs.length?'#c8431f':'#152036');
      }else{
        lastSample=ratio;
        distance=lengths[i];p=positions[i];
        a=positions[Math.max(0,i-1)];b=positions[Math.min(last,i+1)];
        time.textContent=stamp;
        step.textContent=i.toLocaleString('en-US')+' / 2,047';
      }
      pose={point:p,heading:Math.atan2(b[1]-a[1],b[0]-a[0]),fraction:ratio,full:live};
      const x0=p[0]-positions[0][0], y0=p[1]-positions[0][1];
      for(const m of [halo,cursor]){m.setAttribute('cx',X(x0));m.setAttribute('cy',Y(y0));}
      if(length)covered.setAttribute('stroke-dashoffset',1-distance/length);
      else ring.setAttribute('stroke-dashoffset',1-ratio);
      dx.textContent=number(x0);dy.textContent=number(y0);
      echo.draw(ratio);
    }
  });

  function ticks(lo, hi, target) {
    const raw = (hi - lo) / target, unit = 10 ** Math.floor(Math.log10(raw));
    const stride = [1, 2, 2.5, 5, 10].find(k => k * unit >= raw) * unit;
    const list = [];
    for (let i = Math.ceil(lo / stride); i <= Math.floor(hi / stride); i++) {
      list.push(Number((i * stride).toPrecision(6)));
    }
    return list;
  }

  function plot(xyz) {
    positions = xyz;
    const [ox, oy] = xyz[0], left = 52, right = 319, top = 13, bottom = 120;
    let xlo = 0, xhi = 0, ylo = 0, yhi = 0;
    lengths = new Float64Array(xyz.length);
    for (let i = 0; i < xyz.length; i++) {
      const [x, y] = xyz[i];
      xlo = Math.min(xlo, x - ox); xhi = Math.max(xhi, x - ox);
      ylo = Math.min(ylo, y - oy); yhi = Math.max(yhi, y - oy);
      if (i) lengths[i] = lengths[i-1] + Math.hypot(x - xyz[i-1][0], y - xyz[i-1][1]);
    }
    const scale = Math.min((right - left - 28) / Math.max(.01, xhi - xlo),
                           (bottom - top - 28) / Math.max(.3, yhi - ylo));
    const cx = (xhi + xlo) / 2, cy = (yhi + ylo) / 2;
    X = x => +((right + left) / 2 + (x - cx) * scale).toFixed(3);
    Y = y => +((top + bottom) / 2 - (y - cy) * scale).toFixed(3);
    const rx = (right - left) / (2 * scale), ry = (bottom - top) / (2 * scale);
    const ink = value => value === 0 ? '#b5c2d3' : '#e2e8f0';
    const sign = value => String(value).replace('-', '−');
    const grid = [];
    for (const v of ticks(cx - rx, cx + rx, 5.5)) {
      grid.push('<path d="M' + X(v) + ' ' + top + 'V' + bottom + '" stroke="' + ink(v) + '"/>',
                '<text x="' + X(v) + '" y="136">' + sign(v) + '</text>');
    }
    for (const v of ticks(cy - ry, cy + ry, 4.5)) {
      grid.push('<path d="M' + left + ' ' + Y(v) + 'H' + right + '" stroke="' + ink(v) + '"/>',
                '<text x="45" y="' + (Y(v) + 3.7) + '" text-anchor="end">' + sign(v) + '</text>');
    }
    const pixels = xyz.map(p => [X(p[0] - ox), Y(p[1] - oy)]);
    // Simplify only the SVG line. Thousands of subpixel joins on a dashed
    // stroke can stall software rendering. The marker still uses every sample.
    const trace = [pixels[0]];
    function segment(a, b) {
      const [x, y] = pixels[a], [ex, ey] = pixels[b];
      for (let i = a + 1; i < b; i++) {
        const f = (i - a) / (b - a);
        if (Math.hypot(pixels[i][0] - x - f * (ex - x), pixels[i][1] - y - f * (ey - y)) > .05) {
          const middle = (a + b) >> 1;
          segment(a, middle);
          segment(middle, b);
          return;
        }
      }
      trace.push(pixels[b]);
    }
    segment(0, pixels.length - 1);
    const route = 'M' + trace.map(p => p.join(' ')).join('L');
    const [x, y] = pixels[0];
    const dots = live ? flight.indices.map((idx,k)=>{
      const [cx,cy]=pixels[idx];
      return `<circle class="u-waypoint" data-waypoint="${k+1}" cx="${cx}" cy="${cy}" r="${flight.indices.length>50?1.7:2.9}" fill="#152036" stroke="white" stroke-width="1.1"><title>Waypoint ${k+1}</title></circle>`;
    }).join('') : '';
    svg.innerHTML = `<g font-size="11" fill="#50617b" text-anchor="middle">${grid.join('')}
      <text transform="translate(10 66) rotate(-90)" font-weight="600">Δy (m)</text>
      <text x="185" y="153" font-weight="600">Δx (m)</text></g>
      <path d="${route}" fill="none" stroke="#879bb2" stroke-width="2" stroke-dasharray="4 4"/>
      <path id="u-trail" d="${route}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"
        stroke="#c8431f" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <circle cx="${x}" cy="${y}" r="3.4" fill="#152036" stroke="white" stroke-width="1.4"/>
      ${dots}
      <circle id="u-halo" r="11" fill="#e86537" fill-opacity=".21"/>
      <circle id="u-marker" r="5.8" fill="#c8431f" stroke="white" stroke-width="2"/>
      ${lengths.at(-1) ? '' : `<circle id="u-progress" cx="${x}" cy="${y}" r="13" pathLength="1"
        stroke-dasharray="1 1" stroke-dashoffset="1" fill="none" stroke-width="2.2" stroke="#c8431f"
        transform="rotate(-90 ${x} ${y})"/>`}`;
    cursor = get('#u-marker'); halo = get('#u-halo'); covered = get('#u-trail'); ring = get('#u-progress');
    active=Array.from(svg.querySelectorAll('.u-waypoint')).at(-1);
  }
  function refresh() {
    const d=data.sample;
    live=!!(requested && flight);
    routeButton.disabled=!flight;
    routeButton.setAttribute('aria-pressed',String(live));
    sampleButton.setAttribute('aria-pressed',String(!live));
    get('#u-heading').textContent=live?'Flight path':'Motion of sample 0';
    get('#u-step-label').textContent=live?'Leg':'Snapshot';
    slider.setAttribute('aria-label',live?'Position on the flight path':'Snapshot index');
    svg.setAttribute('aria-label',live?'Horizontal displacement along the complete flight':'Horizontal displacement during sample zero');
    get('#u-capture').hidden=!(live && data.allowCapture);
    const ms=live?Math.max(6500,Math.min(20000,flight.duration*1000)):4096;
    const factor=live?flight.duration*1000/ms:1;
    get('#u-rate').textContent=live?(factor===1?'Real time':factor.toFixed(2)+'× speed'):'40× slower';
    get('#u-mnote').textContent=live ? data.label+' · '+flight.length.toFixed(1)+' m · '+flight.duration.toFixed(2)+' s'
      : !flight?'The centre stays fixed. The ring shows elapsed time as the blades rotate.'
      : '2,048 snapshots over 102.4 ms. The marker follows the positions in the export.';
    get('#u-snote').textContent=d.freq+' GHz · '+(d.cid==='single_blade_v0'?'one blade tip':(1+8*d.density)+' scattering points')+
      (live?'. Local 2.4 ms spectra along the route.':'. The white line marks the current snapshot.')+' Free-space line of sight.';
    get('#u-echo-title').textContent=live?'Route echo':'Sample echo';
    plot(live?flight.path:d.xyz);
    echo.load(d,data.station,live?flight:null);
    player.refresh({flight:live,ms,start:live?lastRoute:lastSample});
  }
  routeButton.onclick=()=>{if(flight&&!live){requested=true;refresh();}};
  sampleButton.onclick=()=>{if(live){requested=false;refresh();}};
  get('#u-capture').onclick=()=>{
    if(!flight||!live)return;
    requested=false;lastSample=0;
    capture(lastRoute);
  };
  svg.addEventListener('click',e=>{
    if(!live)return;
    const idx=Number(e.target.dataset.waypoint)-1;
    if(Number.isInteger(idx))player.seek(10000*lengths[flight.indices[idx]]/flight.length);
  });
  function load(sample,station,route,opts={}) {
    data={sample,station,label:opts.label,allowCapture:opts.allowCapture};
    const key=JSON.stringify(route.points);
    if(key!==lastPath) {
      lastPath=key;lastRoute=opts.focus??0;lastSample=0;
      requested=true;
    }
    if(opts.capture){requested=false;lastSample=0;}
    if(opts.focus!=null)lastRoute=opts.focus;
    const path=route.points;
    const cumulative=new Float64Array(path.length);
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      cumulative[i]=cumulative[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    }
    const length=cumulative.at(-1);
    flight=route.speed>0&&length>.1?{path,cumulative,length,speed:route.speed,duration:length/route.speed,
      indices:route.indices,legs:route.indices.slice(1).map(i=>cumulative[i])}:null;
    refresh();
  }
  return {load,pose:()=>pose?{...pose,playing:player.playing}:null};
};
