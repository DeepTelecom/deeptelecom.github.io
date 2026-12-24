// UAV micro-Doppler inside the Generate panel: same map, only the settings change.
// It writes a scenario for the public UAV generator (uav/bundle.js) and draws the flight on the city on screen.
// The map shares station coordinates with City channels. Each station uses
// an independent monostatic run with the same flight and scatterer seed.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const CLS = {
    level_v0:        ['level', '000007', 'Level hover', 0],
    pitch30_v10:     ['p30', '011252', '30° pitch', 10],
    pitch45_v10:     ['p45', '022488', '45° pitch', 10],
    single_blade_v0: ['blade', '033705', 'Isolated blade', 0]
  };
  const N = 2048, bundle = window.DT_UAV, all = q => [...document.querySelectorAll(q)];
  let base = null, sel = null, saved = null, city = 'etoile', key = '';
  // a flight path the user drew or typed: Bézier start, 2 controls, end (x, y), or the straight-line start; one height
  let pendingFocus=null, pendingCapture=false;
  let own = null;   // {pts: points the flight passes through, start: straight-line start, h: height, frac: where the sample starts}
  // where the flight starts in each city (the first Bézier control point), metres in the scene's frame
  const SCENE_MATS = {etoile: ['concrete', 'marble', 'metal', 'wood'], munich: ['brick', 'concrete', 'marble', 'metal', 'wood'], florence: ['concrete', 'marble', 'metal']};   // radio materials of the built-in scenes
  const SCN = {etoile: {n: 'Paris (Étoile)', at: [146, -52]}, munich: {n: 'Munich', at: [-120, -60]}, florence: {n: 'Florence', at: [-60, 10]}};
  const shiftXY = (txt, re, d) => txt.replace(re, (m, k, v) => k + ': ' + String(Math.round((Number(v) + d) * 1000) / 1000));
  const tools=window.dtUavStations;
  const stations=tools.editor({
    map:true,
    changed:()=>update(),
    placement:target=>window.dtMap?.placing?.(target)
  });
  function mapKey(){
    return JSON.stringify([city,window.dtMap?.stations(),window.dtMap?.mats?.()||{}]);
  }

  // the scenario, the class run record and the motion of sample 0, as in uav/builder.js
  function preset(cid, model, frequency, density, k = 'etoile') {
    const blade = cid === 'single_blade_v0';
    if (blade) density = '1';   // one scattering point at the tip
    const text = bundle.files['generator/config/etoile.yaml']
      .replace(/^carrier_frequency_hz: .*$/m, 'carrier_frequency_hz: ' + (frequency === '3.5' ? '3.5' : frequency + '.0') + 'e9')
      .replace(/^body_trajectory_model: .*$/m, 'body_trajectory_model: ' + model)
      .replace(/^points_per_blade: .*$/m, 'points_per_blade: ' + density);
    let txt = text, d = [0, 0];
    if (k !== 'etoile' && SCN[k]) {
      d = [SCN[k].at[0] - SCN.etoile.at[0], SCN[k].at[1] - SCN.etoile.at[1]];
      txt = txt.replace(/^scene_name: .*$/m, 'scene_name: ' + k);
      txt = shiftXY(txt, /^(body_position_x|etoile_control\d_x_m): (.*)$/gm, d[0]);
      txt = shiftXY(txt, /^(body_position_y|etoile_control\d_y_m): (.*)$/gm, d[1]);
    }
    const b = Uint8Array.from(atob(bundle.motion[cid + '/' + model]), c => c.charCodeAt(0)), v = new DataView(b.buffer);
    let xyz = Array.from({length: N}, (_, i) => [0, 1, 2].map(j => v.getFloat32((v.byteLength === 12 ? 0 : i * 12) + j * 4, true) + (d[j] || 0)));
    let extra = {}, mats = null;
    // materials changed in the Materials table: the generator applies them from materials.json, next to scenario.yaml
    const edited = window.dtMap?.mats?.() || {}, names = Object.keys(edited).filter(n => (SCENE_MATS[k] || []).includes(n));
    if (names.length) {
      mats = {frequency_hz: Number(frequency) * 1e9, source: 'DeepTelecom website, values set by the user',
        materials: Object.fromEntries(names.map(n => [n, {relative_permittivity: +edited[n][0].toPrecision(6), conductivity_s_per_m: +edited[n][1].toPrecision(6)}]))};
      txt = txt.replace(/^calibrated_materials_json: .*$/m, 'calibrated_materials_json: materials.json');
      extra.materials_changed = names;
    }
    if (own && (model === 'linear' || own.pts.length >= 2 || own.h !== 70 || own.frac !== 0)) {
      // the user's own path: exact start, no position jitter, so the motion below is the generator's motion
      const r3 = x => String(Math.round(x * 1000) / 1000), set = (k2, x) => { txt = txt.replace(new RegExp('^' + k2 + ': .*$', 'm'), k2 + ': ' + x); };
      const speed = CLS[cid][3], h = own.h;
      set('position_jitter_m', '0.0');
      if (model === 'linear') {
        set('body_position_x', r3(own.start[0])); set('body_position_y', r3(own.start[1])); set('body_position_z', r3(h));
        const [sx, sy, sz] = [own.start[0], own.start[1], h].map(v => Number(r3(v)));
        xyz = Array.from({length: N}, (_, i) => [sx + speed * i / 20000, sy, sz]);
      } else {
        const yv = k2 => Number((txt.match(new RegExp('^' + k2 + ': (.*)$', 'm')) || [])[1]), yv2 = yv;
        // the path through the points is a chain of cubic curves; the generator flies one cubic curve,
        // so the scenario holds the piece where the sample starts, and the start on that piece
        let bez = [0, 1, 2, 3].map(j => [yv('etoile_control' + j + '_x_m'), yv('etoile_control' + j + '_y_m')]), f = own.frac, seg = null;
        if (own.pts.length >= 2) {
          const S = chain(own.pts), Ls = S.map(q => arc(q.map(c => [c[0], c[1], h]))), tot = Ls.reduce((a2, x) => a2 + x, 0), span = speed * (N - 1) / 20000;
          let at = Math.min(Math.max(own.frac, 0), 1) * tot, i = 0;
          while (i < S.length - 1 && at > Ls[i]) { at -= Ls[i]; i++; }
          if (Ls[i] > span) at = Math.min(at, Ls[i] - span);   // keep the 0.1 s sample on this piece
          bez = S[i]; f = Number((Math.max(0, at) / Ls[i]).toFixed(6)); seg = i;
        }
        bez.forEach((q, j) => { set('etoile_control' + j + '_x_m', r3(q[0])); set('etoile_control' + j + '_y_m', r3(q[1])); set('etoile_control' + j + '_z_m', r3(h)); });
        bez = [0, 1, 2, 3].map(j => [yv2('etoile_control' + j + '_x_m'), yv2('etoile_control' + j + '_y_m')]);   // exactly the values written
        set('etoile_start_fraction_min', String(f)); set('etoile_start_fraction_max', String(f));
        xyz = bezierMotion(bez.map(q => [q[0], q[1], Number(r3(h))]), f, speed);
        if (seg != null) extra = {...extra, flight_path_m: own.pts.map(q => [q[0], q[1], h]), flight_path_piece: seg + 1, flight_path_pieces: own.pts.length - 1};
      }
    }
    const run = {class_id: cid, sample_index: 0, scene: 'sionna.rt.scene.' + k, sionna_rt: '2.0.1',
      carrier_frequency_hz: Number(frequency) * 1e9, trajectory: model, scatterers: blade ? 1 : 1 + 8 * Number(density),
      upstream: bundle.repo, revision: bundle.revision, source_sha256: bundle.hashes, ...extra};
    const name = 'DeepTelecom_' + (k === 'etoile' ? '' : k + '_') + cid + '_' + (model === 'linear' ? 'linear' : 'bezier') + '_' + frequency + 'GHz_' + run.scatterers + 'pts';
    return {run, xyz, text: txt, name, cid, model, mats, freq: Number(frequency), density: Number(density)};
  }
  // a smooth path through any number of points (Catmull-Rom), written as one cubic Bézier per pair of points
  function chain(P) {
    if (P.length === 2) return [fit(P)];
    const g = i => P[Math.max(0, Math.min(P.length - 1, i))];
    return P.slice(0, -1).map((a, i) => { const b = g(i + 1), p = g(i - 1), q = g(i + 2);
      return [a, [a[0] + (b[0] - p[0]) / 6, a[1] + (b[1] - p[1]) / 6], [b[0] - (q[0] - a[0]) / 6, b[1] - (q[1] - a[1]) / 6], b]; });
  }
  // length of a cubic Bézier, measured as the generator does (4,096 points)
  function arc(P) {
    const cub = t => [0, 1, 2].map(a => (1 - t) ** 3 * P[0][a] + 3 * (1 - t) ** 2 * t * P[1][a] + 3 * (1 - t) * t * t * P[2][a] + t ** 3 * P[3][a]);
    let L = 0, prev = cub(0);
    for (let i = 1; i < 4096; i++) { const q = cub(i / 4095); L += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]); prev = q; }
    return L;
  }
  // one cubic Bézier through the clicked points: ends fixed, the two controls fitted (exact for up to 4 points)
  function fit(P) {
    const n = P.length, a = P[0], b = P[n - 1];
    if (n === 2) return [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + 2 * (b[0] - a[0]) / 3, a[1] + 2 * (b[1] - a[1]) / 3], b];
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    let A = 0, B = 0, D = 0, X = [0, 0], Y = [0, 0];
    for (let i = 1; i < n - 1; i++) {
      const t = L[i] / L[n - 1], u = 1 - t, b1 = 3 * u * u * t, b2 = 3 * u * t * t, r = [0, 1].map(k => P[i][k] - u ** 3 * a[k] - t ** 3 * b[k]);
      A += b1 * b1; B += b1 * b2; D += b2 * b2;
      for (let k = 0; k < 2; k++) { X[k] += b1 * r[k]; Y[k] += b2 * r[k]; }
    }
    const det = A * D - B * B;
    if (n === 3 || Math.abs(det) < 1e-12) {   // one point in the middle: both controls at the same place
      const i = 1, t = L[i] / L[n - 1], u = 1 - t, c = [0, 1].map(k => (P[i][k] - u ** 3 * a[k] - t ** 3 * b[k]) / (3 * u * u * t + 3 * u * t * t));
      return [a, c, c, b];
    }
    const c1 = [0, 1].map(k => (D * X[k] - B * Y[k]) / det), c2 = [0, 1].map(k => (A * Y[k] - B * X[k]) / det);
    return [a, c1, c2, b];
  }
  // build_body_path of the generator for a cubic Bézier: arc-length table of 4,096 points, start at a fixed fraction
  function bezierMotion(P, frac, speed) {
    const cub = t => [0, 1, 2].map(a => (1 - t) ** 3 * P[0][a] + 3 * (1 - t) ** 2 * t * P[1][a] + 3 * (1 - t) * t * t * P[2][a] + t ** 3 * P[3][a]);
    const M = 4096, T = new Float64Array(M), C = new Float64Array(M);
    let prev = cub(0);
    for (let i = 0; i < M; i++) { T[i] = i / (M - 1); const q = cub(T[i]); C[i] = i ? C[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]) : 0; prev = q; }
    const L = C[M - 1], lo = Math.min(Math.max(frac, 0), 1) * L;
    const start = lo;   // min = max fraction in the scenario, so no random draw (span unused then)
    return Array.from({length: N}, (_, n) => {
      const x = Math.min(Math.max(start + speed * n / 20000, 0), L);
      let a = 0, z = M - 1;
      if (x >= C[z]) return cub(T[z]);
      while (z - a > 1) { const m = (a + z) >> 1; if (C[m] <= x) a = m; else z = m; }
      return cub(T[a] + (x - C[a]) * (T[z] - T[a]) / (C[z] - C[a]));
    });
  }
  const csv = d => 'snapshot_index,time_s,x_m,y_m,z_m\n' + d.xyz.map((p, i) => [i, (i / 20000).toFixed(5), ...p].join(',')).join('\n') + '\n';
  const yaml = (key) => Number((sel.text.match(new RegExp('^' + key + ': (.*)$', 'm')) || [])[1]);

  // what the map draws: the corridor with the sample's start, or the straight line along +x
  function path() {
    if (!sel) return [];
    const p0 = sel.xyz[0];
    if (sel.model === 'linear') return [p0, [p0[0] + 20, p0[1], p0[2]]];
    if (own && own.pts.length >= 2) {
      const o = [];
      for (const Q of chain(own.pts)) for (let n = o.length ? 1 : 0; n <= 24; n++) { const t = n / 24, u = 1 - t; o.push([0, 1].map(a => u ** 3 * Q[0][a] + 3 * u * u * t * Q[1][a] + 3 * u * t * t * Q[2][a] + t ** 3 * Q[3][a]).concat(own.h)); }
      return o;
    }
    const P = [0, 1, 2, 3].map(k => ['x', 'y', 'z'].map(a => yaml(`etoile_control${k}_${a}_m`)));
    const o = [];   // the corridor itself; the sample starts at p0, on it
    for (let n = 0; n <= 32; n++) {
      const t = n / 32, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      o.push([0, 1, 2].map(a => w.reduce((s, x, k) => s + x * P[k][a], 0)));
    }
    return o;
  }
  const bs = stations.current;

  const chart = window.dtDisplacement(document, fraction=>{
    ensureOwn();
    own.frac=fraction;
    pendingCapture=true;
    update();
  });
  const pointsControl = window.dtBladeDensity($('u-dens'), $('blade-status'));

  function routeKey(model) {
    const geometry = !own ? null : model === 'linear' ? [own.start, own.h]
      : (own.pts.length >= 2 || own.h !== 70)
          ? [own.pts.length >= 2 ? own.pts : [], own.h] : null;
    return JSON.stringify([city, model, geometry]);
  }

  function update(draw) {
    const cid = $('u-cond').value, model = $('u-model').value, blade = cid === 'single_blade_v0', [pic, id, title, speed] = CLS[cid];
    const density = pointsControl.sync(blade, routeKey(model));
    base = preset(cid, model, $('u-freq').value, density, city);
    sel = tools.atStation(base,bs(),stations.index,stations.list.length);
    key = mapKey();
    const custom = own && (model === 'linear' || own.pts.length >= 2);
    const pathLabel = !speed ? title : model === 'linear' ? 'Straight line' : custom ? 'Custom path' : 'Cubic Bézier';
    [...$('u-pilot').children].forEach((b, i) => b.setAttribute('aria-pressed', String(!custom && model === (i ? 'linear' : 'etoile_bezier'))));
    const motionLabel = speed ? title + ' · ' + +(speed * 3.6).toFixed(1) + ' km/h' : '0 m/s';
    $('u-pnote').textContent = pathLabel + ' · ' + sel.freq + ' GHz · ' + motionLabel + ' · ' + sel.run.scatterers + (blade ? ' point' : ' points');
    $('u-count').textContent = sel.run.scatterers;
    $('u-model').options[0].textContent = own && own.pts.length >= 2 ? 'Through your points' : speed ? 'Cubic Bézier' : 'Seeded point on the corridor';
    $('u-model').options[1].textContent = speed ? 'Straight line (+x)' : 'Configured start point';
    $('u-cnote').textContent = $('u-freq').value === '28' ? (blade ? 'One rotating blade tip with a fixed centre.' : 'One body and four rotors with two blades each.') : 'Experimental carrier. The released examples use 28 GHz.';
    $('u-ex').src = (window.dtImg || (f => f))('img/' + pic + '.webp');
    $('u-ex').alt = 'Published synthetic spectrogram, ' + title;
    $('u-exid').textContent = 'Published example DTUAV-V1-' + id + ' (Paris), ' + title + ', 28 GHz. Run the package to get yours.';
    $('u-sum').textContent = SCN[city].n + ' · ' + $('u-freq').value + ' GHz · ' + title + ' · ' + (model === 'linear' ? 'straight line' : own && own.pts.length >= 2 ? 'your path, ' + own.pts.length + ' points' : 'Bézier corridor') + (sel.mats ? ' · ' + Object.keys(sel.mats.materials).length + ' material' + (Object.keys(sel.mats.materials).length > 1 ? 's' : '') + ' changed' : '');
    $('gcfg').textContent = sel.text;
    const points=path();
    const indices=own && own.pts.length>=2 && model!=='linear' ? own.pts.map((_,i)=>i*24) : [0,points.length-1];
    const label=(indices.length>2 ? indices.length+' waypoints' : pathLabel);
    chart.load(sel,bs(),{points,indices,speed},{label,allowCapture:model!=='linear',
      focus:pendingFocus,capture:pendingCapture});
    pendingFocus=null;
    pendingCapture=false;
    $('u-export-note').textContent=sel.run.flight_path_piece ?
      'Export · Sample 0 on leg '+sel.run.flight_path_piece+' of '+sel.run.flight_path_pieces+' · 102.4 ms' :
      'Export · Sample 0 · 2,048 snapshots · 102.4 ms';
    rows();
    const count=stations.list.length;
    $('u-bs').textContent = stations.name()+' of '+count;
    $('u-kit').textContent = count===1?'Download run package':'Download all '+count+' stations';
    $('u-yaml').textContent = count===1?'Save YAML':'Save '+stations.name()+' YAML';
    $('u-export-note').textContent+=count===1?'':' · One run per station';
    $('u-spec').setAttribute('aria-label','Micro-Doppler echo from '+stations.name());
    if (on()) setText();
    if (draw !== false) window.dtMap?.redraw();
  }
  const on = () => api.on;
  function setText() { $('src').textContent = 'Click the map, point by point, to draw the flight. Drag to rotate, right-drag to move, scroll to zoom.'; $('src').hidden = false; $('title').textContent = 'UAV micro-Doppler'; $('text').textContent = 'A drone flies over ' + SCN[city].n + '. Choose its flight, preview the motion, then download the code that simulates the echo from its rotors.'; }
  // Re-read coordinates when entering a city or returning from City channels.
  function sync(k){
    if(!SCN[k])return;
    const moved=city!==k;
    city=k;
    if(moved)own=null;
    if(moved||mapKey()!==key){
      if(moved)stations.cancel();
      stations.pull(city);
      update(false);
    }
    if(moved)setTimeout(focus,1500);
  }
  // ---- the flight path editor: each click on the map adds a point the UAV flies through ----
  const MAXP = 200;
  function ensureOwn() { if (!own) own = {pts: [], start: [yaml('body_position_x'), yaml('body_position_y')], h: 70, frac: 0}; }
  function rows() {
    const lin = sel.model === 'linear', R1 = v => Math.round(v * 10) / 10;
    const P = lin ? [own ? own.start : [yaml('body_position_x'), yaml('body_position_y')]] : own ? own.pts : [];
    $('u-fpts').innerHTML = P.length ? P.map((q, i) => `<tr><td>${lin ? 'Start' : i + 1}</td><td><input type="number" step="any" value="${R1(q[0])}" data-i="${i}" data-k="0" aria-label="Point ${i + 1} x"></td><td><input type="number" step="any" value="${R1(q[1])}" data-i="${i}" data-k="1" aria-label="Point ${i + 1} y"></td><td>${lin ? '' : `<button class="x" type="button" data-del="${i}" aria-label="Remove point ${i + 1}">×</button>`}</td></tr>`).join('')
      : '<tr class="e"><td colspan="4">No points yet: click the map, point by point. The default corridor is used until you add two.</td></tr>';
    if (document.activeElement?.id !== 'u-h') $('u-h').value = own ? own.h : 70;
    if (document.activeElement?.id !== 'u-frac') $('u-frac').value = own ? Math.round(own.frac * 1000) / 10 : 0;
    $('u-fracL').hidden = lin;
    $('u-draw').disabled = lin || !own || !own.pts.length;
    $('u-reset').disabled = !own;
    $('u-fnote').textContent = lin ? 'Straight line: click the map to move the start. The public generator flies a straight line along +x only; for another direction, choose the curved path and click two points.'
      : 'Click the map to add waypoints. New points move the sample to the new leg. Choose “Sample here” to inspect and export another part of the route.';
  }
  // A new waypoint changes the last leg. Preview it immediately and
  // place the next export there until the user selects another location.
  function focusLeg(index){
    if (!own || sel.model==='linear') return;
    if(own.pts.length<2){own.frac=0;pendingFocus=0;return;}
    const len=chain(own.pts).map(seg=>arc(seg.map(p=>[p[0],p[1],own.h])));
    const total=len.reduce((a,b)=>a+b,0);
    const k=Math.max(0,Math.min(len.length-1,index));
    own.frac=total?(len.slice(0,k).reduce((a,b)=>a+b,0)+len[k]*.35)/total:0;
    pendingFocus=own.frac;
  }
  function click(p) {
    ensureOwn();
    if (sel.model === 'linear') own.start = p;
    else {
      const l = own.pts[own.pts.length - 1];
      if (l && Math.hypot(p[0] - l[0], p[1] - l[1]) < 2) return false;
      if (own.pts.length >= MAXP) { window.dtMap?.toast(MAXP + ' points at most'); return false; }
      own.pts.push(p);
      focusLeg(own.pts.length-2);
    }
    update();
    return true;
  }
  const marks = () => !sel ? [] : sel.model === 'linear' ? [sel.xyz[0]] : own && own.pts.length ? own.pts.map(q => [q[0], q[1], own.h]) : [sel.xyz[0]];

  // bring the flight into view
  function focus() { const w = path().concat(sel ? [sel.xyz[0]] : []); if (!w.length) return; const c = [0, 1, 2].map(i => w.reduce((s, p) => s + p[i], 0) / w.length); window.dtMap?.focus?.(c); }

  function save(name, blob) {
    window.dtSave(name, blob).then(n => window.dtMap?.toast('Download requested · ' + n), e => window.dtMap?.toast(e.message || 'Could not create the download. Try again.'));
  }

  function setKind(on) {
    const m = window.dtMap;
    stations.cancel();
    if (m && SCN[m.city()] && m.city()!==city) {city=m.city();own=null;}
    if (on) stations.pull(city);
    api.on = on;
    m?.cancelPlacement?.();
    [...$('gkind').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === +on)));
    all('[data-v=generate] .ck').forEach(e => e.hidden = on);
    all('[data-v=generate] .uk').forEach(e => e.hidden = !on);
    $('gknote').textContent = on ? 'Each station transmits and receives its own UAV echo. All stations share the flight path.' : 'A pedestrian or a UAV receives the signal. You get channels, paths and a coverage map.';
    if (on) { saved = saved || [$('title').textContent, $('text').textContent, $('src').textContent]; update(false); focus(); }
    else if (saved) { [$('title').textContent, $('text').textContent, $('src').textContent] = saved; saved = null; }
    m?.redraw();
  }

  const api = {on: false, path, bs, sync, stations,
    start: () => sel ? sel.xyz[0] : null,
    motion: () => sel ? {pose:chart.pose(),speed: CLS[sel.cid][3], tilt: window.dtUavTilt[sel.cid], blade: sel.cid === 'single_blade_v0'} : null, off: () => api.on && setKind(false),
    click, marks, freq: () => Number($('u-freq').value), drawing: () => true, dbl: p => click(p), text: () => sel ? sel.text : '',
    hint: () => stations.pending ? stations.status() :
      (sel?.model === 'linear' ? 'Click the map to move the flight start.' : 'Click the map to add flight points.') +
      ' Select “+ Add a base station” before placing a station.'};
  window.dtUav = api;

  try {
    if (!bundle || typeof window.dtZip !== 'function' || typeof window.dtSave !== 'function') throw Error('Missing UAV package');
    [...$('gkind').children].forEach((b, i) => b.onclick = () => setKind(!!i));
    $('u-opts').addEventListener('change', update);
    [...$('u-pilot').children].forEach((b, i) => b.onclick = () => {
      own = null;
      $('u-model').value = i ? 'linear' : 'etoile_bezier';
      update();
    });
    $('u-reference').onclick = () => {
      own = null;
      $('u-cond').value = 'pitch30_v10';
      $('u-freq').value = '28';
      pointsControl.reset();
      update();
    };
    // Commit typed coordinates once. A partial number is not a new route.
    $('u-fpts').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.i == null || !Number.isFinite(t.valueAsNumber)) { rows(); return; }
      const linear = sel.model === 'linear', i = Number(t.dataset.i);
      ensureOwn();
      const q = linear ? own.start : own.pts[i];
      if (!q) return;
      const point = q.slice();
      point[Number(t.dataset.k)] = t.valueAsNumber;
      if (!linear && [own.pts[i-1], own.pts[i+1]].some(p => p && Math.hypot(p[0]-point[0], p[1]-point[1]) < 2)) {
        window.dtMap?.toast('Keep consecutive waypoints at least 2 m apart.');
        rows();
        return;
      }
      if (linear) own.start = point;
      else {own.pts[i] = point;focusLeg(i-1);}
      update();
    });
    $('u-fpts').addEventListener('click', e => { const d = e.target.dataset.del; if (d == null || !own) return; own.pts.splice(+d, 1);focusLeg(+d-1);update(); });
    for (const el of [$('u-h'), $('u-frac'), $('u-fpts')]) {
      el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    }
    $('u-h').addEventListener('change', e => { const v = e.target.valueAsNumber; if (!(v >= 10 && v <= 300)) { e.target.value = own ? own.h : 70; return; } ensureOwn(); own.h = v; update(); });
    $('u-frac').addEventListener('change', e => { const v = e.target.valueAsNumber; if (!(v >= 0 && v <= 100)) { e.target.value = own ? own.frac * 100 : 0; return; } ensureOwn(); own.frac = v / 100; pendingFocus=own.frac; pendingCapture=true; update(); });
    $('u-draw').onclick = () => { if (own && own.pts.length) { own.pts.pop();focusLeg(own.pts.length-2);update(); } };
    $('u-reset').onclick = () => { own = null; update(); };
    addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && api.on && own && own.pts.length && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) { e.preventDefault(); own.pts.pop();focusLeg(own.pts.length-2);update(); } });
    $('u-kit').onclick = () => {
      if (stations.pending || !base) return;
      const suffix=stations.list.length>1?'_'+stations.list.length+'BS':'';
      save(base.name+suffix+'.zip',tools.packageZip(base,stations,csv));
    };
    $('u-yaml').onclick = () => save(sel.name + '.yaml', new Blob([sel.text], {type: 'application/yaml'}));
    $('u-csv').onclick = () => save(sel.name + '-positions.csv', new Blob([csv(sel)], {type: 'text/csv'}));
    base = sel = preset('pitch30_v10', 'etoile_bezier', '28', '3');
    // #uav opens Generate with the UAV settings
    const fromHash = () => { if (location.hash === '#uav' && !api.on && window.dtMap) setKind(true); };
    addEventListener('hashchange', () => setTimeout(fromHash, 260));
    addEventListener('dtmap', fromHash, {once: true});
  } catch (e) {
    console.error(e);
    $('gkind').children[1].disabled = true;
    $('gknote').textContent = 'The UAV generator files did not load.';
  }
})();
