// One line-of-sight echo calculation for both UAV pages.
window.dtUavTilt = {level_v0: 0, pitch30_v10: 30, pitch45_v10: 45, single_blade_v0: 0};

// Each route column is a short LOS measurement along the actual flight.
// Never downsample the RF stream to the map animation's frame rate.
function dtComputeEcho(sample, station) {
  const turbo = x => [0.13572138 + x * (4.6153926 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943)))),
    0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604)))),
    0.1066733 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))))].map(v => Math.max(0, Math.min(255, Math.round(v * 255))));
  function fft(re, im) {   // in place, radix 2
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const u = i + k, v = u + len / 2, tr = re[v] * cr - im[v] * ci, ti = re[v] * ci + im[v] * cr;
          re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  function echo(d, fGHz, density, B) {
    const N = d.xyz.length;
    const bounds = d.band || [-3200, 1200];
    const fs = 20000, lam = 299792458 / (fGHz * 1e9), k2 = 4 * Math.PI / lam, w = 2 * Math.PI * 25, rad = 0.02, arm = 0.08;
    const blade = d.cid === 'single_blade_v0', th = d.tilt * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
    const ppb = blade ? 1 : Number(density), re = new Float64Array(N), im = new Float64Array(N);
    const pts = [];   // [offset in the body frame (rotor centre), radius, phase, weight]
    if (!blade) pts.push([[0, 0, 0], 0, 0, 1]);
    const rotors = blade ? [[0, 0, 0]] : [[arm, arm, 0], [-arm, arm, 0], [-arm, -arm, 0], [arm, -arm, 0]];
    rotors.forEach((o, r) => { for (let b = 0; b < (blade ? 1 : 2); b++) for (let q = 1; q <= ppb; q++) pts.push([o, (blade ? 1 : q / ppb) * rad, 0.3 + r * Math.PI / 2 + Math.PI * b, blade ? 1 : 0.18 / ppb]); });
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // Factor out the common rotor angle without approximating the ranges.
    const basis = pts.map(([[x,y,z],r,a,g]) => [x,y,z,r*Math.cos(a),r*Math.sin(a),g]);
    for (let n=0; n<N; n++) {
      const t = d.times ? d.times[n] : n/fs, p = d.xyz[n];
      const ct = Math.cos(w*t), st = Math.sin(w*t);
      const px = p[0]-B[0], py = p[1]-B[1], pz = p[2]-B[2];
      let sr=0, si=0;
      for (let j=0; j<basis.length; j++) {
        const b = basis[j], x = b[0]+ct*b[3]-st*b[4];
        const dx = px+c*x+sn*b[2], dy = py+b[1]+st*b[3]+ct*b[4], dz = pz-sn*x+c*b[2];
        const rr = Math.max(1e-16, dx*dx+dy*dy+dz*dz);
        const angle = -k2*Math.sqrt(rr), weight = b[5]/rr;
        sr += weight*Math.cos(angle);
        si += weight*Math.sin(angle);
      }
      re[n]=sr; im[n]=si;
    }
    let pw = 0; for (let n = 0; n < N; n++) pw += re[n] * re[n] + im[n] * im[n];
    const sd = Math.sqrt(pw / N / 2 / Math.pow(10, 3));   // 30 dB signal-to-noise
    for (let n = 0; n < N; n++) { const u = Math.max(rnd(), 1e-12), v = rnd(), m = sd * Math.sqrt(-2 * Math.log(u)); re[n] += m * Math.cos(2 * Math.PI * v); im[n] += m * Math.sin(2 * Math.PI * v); }
    // Route windows are independent. Sample 0 uses the native 12-snapshot hop.
    const W = 48, hop = d.times ? 48 : 12, F = 512, frames = Math.floor((N - W) / hop) + 1, lo = Math.ceil(bounds[0] / fs * F) + F / 2, hi = Math.floor(bounds[1] / fs * F) + F / 2;
    const db = [], fr = new Float64Array(F), fi = new Float64Array(F);
    let top = -1e9;
    for (let m = 0; m < frames; m++) {
      fr.fill(0); fi.fill(0);
      for (let k = 0; k < W; k++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / W); fr[k] = re[m * hop + k] * h; fi[k] = im[m * hop + k] * h; }
      fft(fr, fi);
      const col = new Float64Array(hi - lo + 1);
      for (let b = lo; b <= hi; b++) { const k = (b - F / 2 + F) % F; col[b - lo] = 10 * Math.log10(fr[k] * fr[k] + fi[k] * fi[k] + 1e-300); top = Math.max(top, col[b - lo]); }
      db.push(col);
    }
    return {db, top, frames, bins: hi - lo + 1};
  }

  if (sample.route) {
    const {path, cumulative, duration, frames} = sample.route;
    const end = cumulative[cumulative.length-1], W = 48, span = (W-1)/20000;
    const times = new Float64Array(frames*W), xyz = new Array(times.length);
    // Sample each 2.4 ms window at 20 kHz. Place the windows across the flight.
    for (let i=0; i<frames; i++) {
      const start = i/(frames-1) * (duration-span);
      let lo=0, hi=path.length-1;
      const d = start/duration * end;
      while (hi-lo>1) {
        const mid=(lo+hi)>>1;
        if (cumulative[mid]<=d) lo=mid; else hi=mid;
      }
      for (let j=0; j<W; j++) {
        const n=i*W+j, t=times[n]=start+j/20000, distance=Math.min(end,t/duration*end);
        while (hi<path.length-1 && cumulative[hi]<distance) hi++;
        lo=hi-1;
        const a=path[lo], b=path[hi];
        const f=(distance-cumulative[lo])/Math.max(1e-12,cumulative[hi]-cumulative[lo]);
        xyz[n]=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
      }
    }
    sample.times=times;sample.xyz=xyz;
  }
    const e = echo(sample, sample.freq, sample.density, station), img = new ImageData(e.frames, e.bins);
    for (let m = 0; m < e.frames; m++) for (let b = 0; b < e.bins; b++) {
      const x = Math.max(0, Math.min(1, (e.db[m][b] - e.top + 55) / 55)), [r, g, bl] = turbo(x), o = ((e.bins - 1 - b) * e.frames + m) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = bl; img.data[o + 3] = 255;
    }

    return img;
}
window.dtDrawUavEcho = function(cv, sample, station) {
  const img=dtComputeEcho({xyz:sample.xyz, cid:sample.cid, density:sample.density, freq:sample.freq, tilt:window.dtUavTilt[sample.cid]},station);
  cv.width=img.width;cv.height=img.height;
  cv.getContext('2d').putImageData(img,0,0);
};

// Discard work for old routes when the user edits a point mid-computation.
window.dtEchoView = function (root) {
  const q = s => root.querySelector(s);
  const canvas = q('#u-spec'), playhead = q('.uspec i'), ax = q('.uax').children;
  const buffer = document.createElement('canvas'), out = canvas.getContext('2d');
  canvas.width=600; canvas.height=290;
  let fraction=0, ready=false, worker=null, revision=0, duration, full, timer;
  const stamp = t => full ? t.toFixed(2)+' s' : (1000*t).toFixed(2)+' ms';
  function draw(f) {
    fraction=f;
    const span = full ? .30 : .58, start = (1-span)*f;
    const px = f * (canvas.width-2);
    playhead.style.left='calc('+100*f+'% - '+2*f+'px)';
    ax[0].textContent=stamp(start*duration);
    ax[1].textContent=stamp(f*duration);
    ax[2].textContent=stamp((start+span)*duration);
    if (!ready) return;
    out.drawImage(buffer, start*buffer.width, 0, span*buffer.width, buffer.height, 0, 0, canvas.width, canvas.height);
    out.fillStyle='rgba(10,22,47,0.16)';
    out.fillRect(px+2,0,canvas.width,canvas.height);
  }
  function load(d, station, flight) {
    const id=++revision;
    if (worker) {worker.terminate();worker=null;}
    clearTimeout(timer);
    ready=false;full=!!flight;duration=flight?flight.duration:2047/20000;
    const cutoff=Math.ceil((2*(flight?flight.speed+3.2:3.2)*d.freq*1e9/299792458+700)/500)*500;
    const band=flight?[-cutoff,cutoff]:[-3200,d.wideBand?3200:1200];
    q('#u-band').textContent=flight?'±'+(cutoff/1000)+' kHz':d.wideBand?'±3.2 kHz':'−3.2 to +1.2 kHz';
    const sample={cid:d.cid,density:d.density,freq:d.freq,tilt:window.dtUavTilt[d.cid],band};
    if (flight) {
      sample.route={path:flight.path,cumulative:flight.cumulative,duration,frames:Math.min(960,Math.max(480,flight.legs.length*8))};
    } else sample.xyz=d.xyz;
    function show(img) {
      if (id!==revision) return;
      buffer.width=img.width; buffer.height=img.height;
      buffer.getContext('2d').putImageData(img,0,0);
      ready=true;
      canvas.setAttribute('aria-busy','false');
      q('#u-computing').hidden=true;
      draw(fraction);
    }
    canvas.setAttribute('aria-busy','true');
    q('#u-computing').hidden=false;
    out.fillStyle='#142039';out.fillRect(0,0,canvas.width,canvas.height);
    if (!flight) { show(dtComputeEcho(sample,station));return; }
    const fallback=()=>{if(id===revision)show(dtComputeEcho(sample,station));};
    // Coalesce consecutive edits before spawning the numerical work.
    timer=setTimeout(()=>{
      if (id!==revision) return;
      let url;
      try {
        const source=dtComputeEcho.toString()+'\nself.onmessage = e => {const img=dtComputeEcho(...e.data);self.postMessage(img);};';
        url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        const active = worker = new Worker(url);
        active.onmessage=e=>{active.terminate();if(id!==revision)return;worker=null;show(e.data);};
        active.onerror=e=>{e.preventDefault();active.terminate();if(id!==revision)return;worker=null;fallback();};
        active.postMessage([sample,station]);
      } catch (err) {fallback();}
      finally {if(url)URL.revokeObjectURL(url);}
    },40);
  }
  return {load,draw};
};
