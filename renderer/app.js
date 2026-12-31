// Pulse Player page: listens to the PC's sound, shows the Spotify song, and draws the two designs in three modes.
const Q = new URLSearchParams(location.search), DEMO = Q.get('demo') === '1';
const EMBER = [[255, 107, 53], [255, 196, 84], [206, 52, 104], [58, 18, 50]];
const store = { get: (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
let mode = 'standard', design = Q.get('design') || store.get('design', 'plasma'), coverColors = store.get('colors', 'ember') === 'cover';
const glcv = $('gl'), c2 = $('c2'), ctx = c2.getContext('2d');
const T = { title: 'Nothing playing', artist: 'Start a song in Spotify', c: EMBER, art: TR[0].art, prev: null, coverPal: null, real: false };
let media = { pos: 0, dur: 0, at: performance.now(), playing: false };
A.playing = false;
const say = t => { $('msg').textContent = t; };

/* ---------- colors from the album cover ---------- */
function extractPal(img) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data, bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 })); let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn; if (!dl) continue;
    let h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; h = ((h / 6) + 1) % 1;
    const w = (dl / mx) * (dl / mx) * (mx / 255), o = bins[Math.floor(h * 12) % 12]; o.w += w; o.r += r * w; o.g += g * w; o.b += b * w; total += w;
  }
  if (total < 12) return [[236, 236, 242], [160, 172, 196], [112, 122, 146], [20, 20, 28]];
  bins.sort((a, b) => b.w - a.w);
  const vivid = o => { const c = [o.r / o.w, o.g / o.w, o.b / o.w], k = 235 / Math.max(...c, 1); return c.map(v => Math.min(255, v * Math.max(1, k))); };
  const c0 = vivid(bins[0]), c1 = bins[1].w > bins[0].w * .12 ? vivid(bins[1]) : mix(c0, WHITE, .5), c2 = bins[2].w > bins[0].w * .08 ? vivid(bins[2]) : mix(c0, c1, .5);
  return [c0, c1, c2, mix(c0, [0, 0, 0], .82)];
}
// Windows gets Spotify covers inside a dark frame with a logo under them. Cut the real cover out when that frame is there.
function cropCover(img) {
  const w = img.naturalWidth, h = img.naturalHeight, t = document.createElement('canvas'); t.width = w; t.height = h; const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const flat = (sx, sy, sw, sh) => { const d = x.getImageData(sx, sy, sw, sh).data; let mn = 255, mx = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; if (v < mn) mn = v; if (v > mx) mx = v; } return mx - mn < 14; };
  const framed = w === h && flat(0, 0, Math.round(w * .09), Math.round(h * .75)) && flat(Math.round(w * .91), 0, Math.round(w * .09), Math.round(h * .75));
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
  if (framed) c.drawImage(img, w * .11, 0, w * .78, h * .78, 0, 0, 512, 512); else c.drawImage(img, 0, 0, 512, 512);
  return cv;
}
function applyColors() {
  T.c = (coverColors && T.coverPal ? T.coverPal : EMBER).map(c => hueRot(c, dj.fx[2] * 360));
  document.documentElement.style.setProperty('--accent', rgb(T.c[0]));
  $('colors').textContent = coverColors ? 'Colors: Album cover' : 'Colors: Ember';
}

/* ---------- the song Spotify is playing ---------- */
const fallbackArt = TR[0].art.toDataURL();
$('art').src = fallbackArt;
function onMedia(m) {
  if (m.found === false) { T.title = 'Nothing playing'; T.artist = 'Start a song in Spotify'; T.real = false; media.playing = false; paint(); return; }
  if (m.title !== undefined && (m.title !== T.title || m.artist !== T.artist)) {
    if (T.real) T.prev = { title: T.title, artist: T.artist, art: T.art, c: T.c };
    T.title = m.title || 'Unknown song'; T.artist = m.artist || ''; T.real = true;
  }
  if (m.thumb) {
    const img = new Image(); img.onload = () => { const cv = cropCover(img); T.art = cv; T.coverPal = extractPal(cv); applyColors(); $('art').src = cv.toDataURL(); }; img.src = m.thumb;
  } else if (m.thumb === '') { T.art = TR[0].art; T.coverPal = null; applyColors(); $('art').src = fallbackArt; }
  if (typeof m.vol === 'number' && m.vol >= 0) dj.known = true;
  if (typeof m.vol === 'number' && m.vol >= 0 && !grab && xfGain() > .05 && Math.abs(m.vol - dj.vol * xfGain()) > .02) dj.vol = clamp(m.vol / xfGain());
  media = { pos: m.pos || 0, dur: m.dur || 0, at: performance.now(), playing: !!m.playing };
  paint();
}
function paint() {
  $('title').textContent = T.title; $('artist').textContent = T.artist;
  $('playicon').setAttribute('d', media.playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 3l12 7-12 7z');
}
function songClock() {
  const pos = Math.min(media.dur || 1e9, media.pos + (media.playing ? (performance.now() - media.at) / 1000 : 0));
  A.len = media.dur || 1; A.prog = media.dur ? clamp(pos / media.dur) : 0; A.playing = media.playing;
  return pos;
}

/* ---------- live sound from the PC ---------- */
let an = null, fd, td, live = false, peak = .3, wpeak = .3, bAvg = 0, lastBeat = 0, gaps = [];
const raw = new Float32Array(96);
async function startAudio() {
  try {
    const st = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
    st.getVideoTracks().forEach(t => t.stop());
    if (!st.getAudioTracks().length) throw new Error('no audio');
    const ac = new AudioContext(); an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .55;
    ac.createMediaStreamSource(st).connect(an); fd = new Uint8Array(1024); td = new Uint8Array(2048); live = true;
    if (Q.get('shot') === '1') window.__audio = () => { an.getByteFrequencyData(fd); return Math.max(...fd); };
  } catch (e) { live = false; say('Could not listen to the PC sound, so a demo beat is moving the visuals.'); setTimeout(() => say(''), 8000); }
}
function liveAudio(dt) {
  an.getByteFrequencyData(fd); an.getByteTimeDomainData(td);
  let mx = 0;
  for (let i = 0; i < 96; i++) {
    const lo = 1 + Math.pow(i / 95, 2.3) * 620, hi = 1 + Math.pow((i + 1) / 95, 2.3) * 620; let s = 0, k = 0;
    for (let q = lo | 0; q <= hi; q++) { s += fd[q]; k++; }
    raw[i] = Math.pow(s / k / 255, 1.6) * (1 + i / 95 * .8); if (raw[i] > mx) mx = raw[i];
  }
  peak = Math.max(peak * (1 - dt * .04), mx, .1);            // auto level: quiet volume still moves the visuals
  const g = .95 / peak;
  for (let i = 0; i < 96; i++) { const v = clamp(raw[i] * g, 0, 1.25); A.F[i] += (v - A.F[i]) * (v > A.F[i] ? .6 : .2); }
  let wm = 0; for (let j = 0; j < 256; j++) { const v = (td[j * 4] - 128) / 128; A.Wv[j] = v; if (Math.abs(v) > wm) wm = Math.abs(v); }
  wpeak = Math.max(wpeak * (1 - dt * .04), wm, .05); for (let j = 0; j < 256; j++) A.Wv[j] = clamp(A.Wv[j] / wpeak * .9, -1, 1);
  let b = 0; for (let i = 0; i < 6; i++) b += clamp(raw[i] * g); b /= 6; bAvg += (b - bAvg) * .06;
  A.onBeat = false;
  if (b > bAvg * 1.28 && b > .35 && A.t - lastBeat > .26) {
    const gp = A.t - lastBeat; lastBeat = A.t; A.onBeat = true; A.beatN++; A.kick = 1;
    if (gp < 1.5) { gaps.push(gp); if (gaps.length > 12) gaps.shift(); const s = [...gaps].sort((x, y) => x - y); let bpm = 60 / s[s.length >> 1]; while (bpm < 75) bpm *= 2; while (bpm > 180) bpm /= 2; A.bpm = Math.round(bpm); }
  }
  A.kick *= Math.exp(-dt * 7);
  const gap = gaps.length ? gaps[gaps.length - 1] : .5; A.beat = clamp((A.t - lastBeat) / gap);
}

/* ---------- Plasma core (runs on the graphics card) ---------- */
const FRAG = `precision highp float;
uniform vec2 R;uniform float T,B,M,K,E,QL,IM;uniform vec3 C1,C2,C3;uniform sampler2D SP;
float sp(float x){return texture2D(SP,vec2(clamp(x,0.,1.),.5)).r;}
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<7;i++){if(float(i)>=QL)break;s+=a*noise(p);p=p*2.02+vec3(1.7,9.2,3.1);a*=.5;}return s;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/min(R.x,R.y);p.y-=.03;p*=1.-.035*K*IM;
 float r=length(p);vec2 dir=p/max(r,1e-4);
 float s=sp(abs(atan(p.x,-p.y))/3.14159*.92);
 float rad=.25+.035*B+.02*K;
 vec2 g=floor(gl_FragCoord.xy/3.);
 vec3 col=C3*.07+vec3(step(.9975,hash(vec3(g,1.)))*(.4+.4*sin(T*2.+g.x)));
 if(IM>.5){float nb=fbm(vec3(p*1.6+vec2(T*.02,0.),T*.03));col+=C3*.55*nb*nb+C1*.1*pow(fbm(vec3(p*2.5,T*.05+4.)),3.);}
 float d=max(r-rad,0.);
 float fl=fbm(vec3(dir*2.4,r*5.-T*.9));
 float reach=.035+.2*s+.05*B;
 float cor=exp(-d/reach)*(.45+1.1*fl);
 float streak=pow(fbm(vec3(dir*7.,T*.5+r*2.)),3.)*exp(-d/(reach*2.))*3.;
 vec3 cc=mix(C2,C1,clamp(d/reach*.55,0.,1.));
 col+=cc*(cor+streak)+C3*.5*exp(-d*4.5)*(.4+B);
 if(IM>.5){float rays=pow(noise(vec3(dir*16.,T*.35)),4.)*exp(-d*2.4)*(.5+2.2*s);col+=mix(C2,vec3(1.),.3)*rays;}
 float z=sqrt(max(rad*rad-r*r,0.));vec3 n=vec3(p,z)/rad;
 float ca=cos(T*.15),sa=sin(T*.15);vec3 q=vec3(n.x*ca+n.z*sa,n.y,-n.x*sa+n.z*ca)*2.3;
 float d1=fbm(q+vec3(0.,T*.25,0.));float d2=fbm(q*1.7+d1*2.2+vec3(T*.3,0.,M*1.2));
 float cells=pow(d2,1.4);
 vec3 sc=mix(C3*.3,C1,smoothstep(.12,.5,cells));sc=mix(sc,C2,smoothstep(.42,.72,cells));
 sc+=vec3(1.)*smoothstep(.62,.9,cells)*(.5+B);
 sc*=.6+.8*E+.5*K;sc+=mix(C1,C2,.5)*pow(1.-n.z,2.5)*1.7;
 col=mix(col,sc,smoothstep(rad,rad-.005,r));
 col*=1.-.35*IM*smoothstep(.45,1.05,length((gl_FragCoord.xy-.5*R)/R));
 col=1.-exp(-col*1.45);gl_FragColor=vec4(col,1.);}`;
let G = null;
function initGL() {
  const gl = glcv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); return; } gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const l = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR);
  for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE);
  const U = {}; for (const n of ['R', 'T', 'B', 'M', 'K', 'E', 'QL', 'IM', 'C1', 'C2', 'C3', 'SP']) U[n] = gl.getUniformLocation(p, n);
  G = { gl, U, buf: new Uint8Array(64) };
}
const QUALITY = { gaming: 3, standard: 5, immersion: 7 };
function drawPlasmaGL() {
  if (!G) return; const { gl, U, buf } = G; gl.viewport(0, 0, glcv.width, glcv.height);
  for (let i = 0; i < 64; i++) buf[i] = clamp(fs(A, i / 63)) * 255;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 64, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, buf);
  gl.uniform2f(U.R, glcv.width, glcv.height); gl.uniform1f(U.T, A.t % 600); gl.uniform1f(U.B, A.bass); gl.uniform1f(U.M, A.mid); gl.uniform1f(U.K, A.kick); gl.uniform1f(U.E, A.energy);
  gl.uniform1f(U.QL, QUALITY[mode]); gl.uniform1f(U.IM, mode === 'immersion' ? 1 : 0);
  [['C1', 0], ['C2', 1], ['C3', 3]].forEach(([n, i]) => gl.uniform3f(U[n], T.c[i][0] / 255, T.c[i][1] / 255, T.c[i][2] / 255));
  gl.uniform1i(U.SP, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// embers and shock rings drawn over the star (standard and full immersion only)
let embers = [], rings = [];
function drawPlasmaOverlay(w, h) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  if (mode === 'gaming') return;
  const m = Math.min(w, h), cx = w / 2, cy = h / 2 - .03 * m, rad = (.25 + .035 * A.bass + .02 * A.kick) * m, big = mode === 'immersion';
  const spawn = n => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = (.12 + Math.random() * .5) * m * (.4 + A.energy); embers.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, k: Math.random() }); } };
  if (A.onBeat) { spawn(big ? 70 : 24); rings.push({ r: rad, a: big ? .6 : .35 }); }
  if (Math.random() < A.energy * (big ? 1.6 : .5)) spawn(1 + (big ? 2 : 0));
  if (embers.length > 900) embers.splice(0, embers.length - 900);
  ctx.globalCompositeOperation = 'lighter';
  rings = rings.filter(o => (o.r += A.dt * m * .55, o.a -= A.dt * .7, o.a > 0));
  for (const o of rings) { ctx.strokeStyle = rgb(T.c[1], o.a); ctx.lineWidth = m * .003 * (1 + o.a * 3); ctx.beginPath(); ctx.arc(cx, cy, o.r, 0, TAU); ctx.stroke(); }
  embers = embers.filter(p => (p.x += p.vx * A.dt, p.y += p.vy * A.dt, p.vx *= .99, p.vy *= .99, p.l -= A.dt * .55, p.l > 0));
  ctx.lineWidth = Math.max(1.2, m * .0022); ctx.lineCap = 'round';
  for (const p of embers) { ctx.strokeStyle = rgb(mix(pal(T, p.k), WHITE, .45), p.l * .9); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); ctx.stroke(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt';
}

/* ---------- DJ booth ---------- */
// What the DJ controls are set to. EQ, lights, wave, color and react change the visuals; vol and the crossfader change Spotify's real volume.
const DJ_DEFAULT = { eq: [.5, .5, .5], fx: [.5, .5, 0], react: .5 };
const dj = { eq: [.5, .5, .5], fx: [.5, .5, 0], react: .5, xf: .5, vol: 1, drag: null };
const saveDJ = () => store.set('dj', JSON.stringify({ eq: dj.eq, fx: dj.fx, react: dj.react }));
const DJ = DES[0], djS = { ui: dj }; DJ.init(djS);
const xfGain = () => dj.xf <= .5 ? 1 : (1 - dj.xf) * 2;         // sliding toward the empty deck B fades Spotify out
let volAt = 0, volT = null;
function sendVol() { const go = () => { volAt = performance.now(); volT = null; player.baseVol(dj.vol); player.control('vol ' + (dj.vol * xfGain()).toFixed(3)); }; if (performance.now() - volAt > 50) go(); else if (!volT) volT = setTimeout(go, 50); }
function hueRot(c, deg) {
  if (!deg) return c; const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), [r, g, b] = c;
  return [r * (.213 + cs * .787 - sn * .213) + g * (.715 - cs * .715 - sn * .715) + b * (.072 - cs * .072 + sn * .928),
    r * (.213 - cs * .213 + sn * .143) + g * (.715 + cs * .285 + sn * .140) + b * (.072 - cs * .072 - sn * .283),
    r * (.213 - cs * .213 - sn * .787) + g * (.715 - cs * .715 + sn * .715) + b * (.072 + cs * .928 + sn * .072)].map(v => clamp(v, 0, 255));
}
function djHit(x, y) {
  for (let i = 0; i < 3; i++) { if (Math.hypot(x - 418, y - (270 + i * 56)) < 23) return { k: 'eq', i }; if (Math.hypot(x - 542, y - (270 + i * 56)) < 23) return { k: 'fx', i }; }
  if (x > 404 && x < 558 && y > 444 && y < 488) return { k: 'xf' };
  if (Math.abs(x - 48) < 18 && y > 228 && y < 446) return { k: 'vol' };
  if (Math.abs(x - 912) < 18 && y > 228 && y < 446) return { k: 'react' };
  if (Math.hypot(x - 205, y - 336) < 136) return { k: 'deckA', cx: 205 };
  if (Math.hypot(x - 755, y - 336) < 136) return { k: 'deckB', cx: 755 };
  return null;
}
function toBooth(e) { const w = innerWidth, h = innerHeight, s = Math.min(w / W, h / H); return [(e.clientX - (w - W * s) / 2) / s, (e.clientY - (h - H * s) / 2) / s]; }
let grab = null;
function djSet(h, x, y) {
  if (h.k === 'eq' || h.k === 'fx') { dj[h.k][h.i] = clamp(grab.v0 - (y - grab.y0) / 110); if (h.k === 'fx' && h.i === 2) applyColors(); }
  else if (h.k === 'xf') { dj.xf = clamp((x - 429) / 110); sendVol(); }
  else if (h.k === 'vol') { dj.vol = clamp(1 - (y - 252) / 180); sendVol(); }
  else if (h.k === 'react') dj.react = clamp(1 - (y - 252) / 180);
  else {
    const ang = Math.atan2(y - 336, x - h.cx); let d = ang - grab.ang; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; grab.ang = ang; grab.total += d; grab.moved += Math.abs(d);
    const now = performance.now(), dt = Math.max(.004, (now - grab.at) / 1000); grab.at = now;
    if (h.k === 'deckA') djS.rot += d; else { djS.rotB += d; djS.vB = clamp(d / dt, -25, 25); }
  }
}
c2.addEventListener('pointerdown', e => {
  if (design !== 'dj' || e.button !== 0) return; const [x, y] = toBooth(e), h = djHit(x, y); if (!h) return;
  try { c2.setPointerCapture(e.pointerId); } catch { } c2.style.cursor = 'grabbing';
  grab = { h, y0: y, v0: h.k === 'eq' || h.k === 'fx' ? dj[h.k][h.i] : 0, ang: Math.atan2(y - 336, x - (h.cx || 0)), total: 0, moved: 0, at: performance.now() };
  if (h.k.startsWith('deck')) { dj.drag = h.k; if (h.k === 'deckB') djS.vB = 0; } else djSet(h, x, y);
});
c2.addEventListener('pointermove', e => {
  if (design !== 'dj') { c2.style.cursor = ''; return; } const [x, y] = toBooth(e);
  if (grab) djSet(grab.h, x, y); else c2.style.cursor = djHit(x, y) ? 'grab' : '';
});
const djRelease = () => {
  if (!grab) return; const g = grab; grab = null; dj.drag = null; c2.style.cursor = '';
  if (g.h.k === 'deckA') {
    if (g.moved < .06) player.control('toggle');                                  // a tap on the playing deck plays or pauses
    else if (media.dur) { const to = clamp(songClock() + g.total / TAU * 5, 0, Math.max(0, media.dur - 1)); media.pos = to; media.at = performance.now(); player.control('seek ' + to.toFixed(2)); }
  }
  saveDJ();
};
c2.addEventListener('pointerup', djRelease); c2.addEventListener('pointercancel', djRelease);
c2.addEventListener('dblclick', e => {
  if (design !== 'dj') return; const h = djHit(...toBooth(e)); if (!h) return;
  if (h.k === 'eq' || h.k === 'fx') { dj[h.k][h.i] = DJ_DEFAULT[h.k][h.i]; applyColors(); } else if (h.k === 'react') dj.react = .5; else if (h.k === 'xf') { dj.xf = 0; sendVol(); }
  saveDJ();
});
function drawDJ(w, h) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, w, h);
  const s = Math.min(w / W, h / H); ctx.setTransform(s, 0, 0, s, (w - W * s) / 2, (h - H * s) / 2);
  DJ.draw(ctx, A, djS, T);
  if (mode !== 'immersion') return;
  // club lights: beams that swing with the music and a flash on every kick
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x0 = 80 + i * 160, a = Math.PI / 2 + Math.sin(A.t * .6 + i * 1.3) * .5 + (i % 2 ? 1 : -1) * A.kick * .18, len = 660, hw = 22 + A.bass * 22;
    const x1 = x0 + Math.cos(a) * len, y1 = -20 + Math.sin(a) * len, g = ctx.createLinearGradient(x0, -20, x1, y1), col = pal(T, i / 5);
    g.addColorStop(0, rgb(col, (.07 + A.energy * .1 + A.kick * .06) * (.3 + dj.fx[0] * 1.4))); g.addColorStop(1, rgb(col, 0)); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x0 - 5, -20); ctx.lineTo(x0 + 5, -20); ctx.lineTo(x1 + Math.sin(a) * hw, y1 - Math.cos(a) * hw); ctx.lineTo(x1 - Math.sin(a) * hw, y1 + Math.cos(a) * hw); ctx.fill();
  }
  const g = ctx.createRadialGradient(W / 2, H / 2, 240, W / 2, H / 2, 620); g.addColorStop(0, rgb(T.c[0], 0)); g.addColorStop(1, rgb(T.c[0], .04 + A.kick * .2)); ctx.fillStyle = g; ctx.fillRect(-200, -100, W + 400, H + 200);
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- sizes, modes, the frame loop ---------- */
const FPS = { standard: 60, immersion: 0, gaming: 30 };     // 0 = as fast as the screen allows
function resize() {
  const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight, s2 = mode === 'gaming' ? 1 : Math.min(dpr, 2), sg = mode === 'gaming' ? .7 : mode === 'immersion' ? 1 : .85;
  c2.width = Math.max(2, Math.round(w * s2)); c2.height = Math.max(2, Math.round(h * s2));
  glcv.width = Math.max(2, Math.round(w * dpr * sg)); glcv.height = Math.max(2, Math.round(h * dpr * sg));
}
function setDesign(d) {
  design = d === 'dj' ? 'dj' : 'plasma'; store.set('design', design);
  document.body.classList.toggle('design-dj', design === 'dj'); document.body.classList.toggle('design-plasma', design !== 'dj');
  document.querySelectorAll('#designs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.design === design));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c2.width, c2.height);
}
function onMode(m) {
  mode = m; document.body.className = document.body.className.replace(/mode-\w+/, 'mode-' + m);
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  resize(); wake();
}
let last = performance.now(), hudAt = 0;
const Fsm = A.F, Fout = new Float32Array(96);
function frame(now) {
  requestAnimationFrame(frame);
  const cap = FPS[mode]; if (cap && now - last < 1000 / cap - 2) return;
  const dt = Math.min(.1, (now - last) / 1000); last = now; A.dt = dt; A.t += dt;
  const pos = songClock();
  A.F = Fsm;
  if (live && !DEMO) liveAudio(dt); else { simAudio(dt); if (T.real) songClock(); }
  const gl = dj.eq[2] * 2, gm = dj.eq[1] * 2, gh = dj.eq[0] * 2, rc = .3 + dj.react * 1.4;
  for (let i = 0; i < 96; i++) Fout[i] = clamp(Fsm[i] * (i < 10 ? gl : i < 50 ? gm : gh) * rc, 0, 1.25);
  A.F = Fout;
  bands();
  if (design === 'dj') { DJ.tick(A, djS, T); if (mode === 'gaming' || !window.MXUI) drawDJ(c2.width, c2.height); else MXUI.frame(now); } else { drawPlasmaGL(); drawPlasmaOverlay(c2.width, c2.height); }
  if (now - hudAt > 250) { hudAt = now; $('bar').firstElementChild.style.width = (A.prog * 100).toFixed(1) + '%'; $('time').textContent = media.dur ? `${fmt(pos)} / ${fmt(media.dur)}` : ''; }
}

/* ---------- controls ---------- */
let idleT; function wake() { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), mode === 'standard' ? 4000 : 2200); }
addEventListener('mousemove', wake); addEventListener('mousedown', wake);
addEventListener('resize', resize);
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => player.setMode(b.dataset.mode));
document.querySelectorAll('#designs button').forEach(b => b.onclick = () => setDesign(b.dataset.design));
const toggleColors = () => { coverColors = !coverColors; store.set('colors', coverColors ? 'cover' : 'ember'); applyColors(); };
$('colors').onclick = toggleColors;
$('min').onclick = () => player.window('min'); $('close').onclick = () => player.window('close');
$('prev').onclick = () => player.control('prev'); $('next').onclick = () => player.control('next'); $('play').onclick = () => player.control('toggle');
addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return; wake();
  if (design === 'dj' && mode !== 'gaming' && e.target.closest && e.target.closest('#mixer')) return;   // keys typed on the mixer belong to its controls
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); player.control('toggle'); }
  else if (k === 'arrowright') player.control('next'); else if (k === 'arrowleft') player.control('prev');
  else if (k === '1') player.setMode('standard'); else if (k === '2' || k === 'f') player.setMode('immersion'); else if (k === '3') player.setMode('gaming');
  else if (k === 'escape' && mode !== 'standard') player.setMode('standard');
  else if (k === 'v') setDesign(design === 'dj' ? 'plasma' : 'dj'); else if (k === 'c') toggleColors();
});
player.onMedia(onMedia); player.onMode(onMode); player.onKey(k => { if (k === 'design') setDesign(design === 'dj' ? 'plasma' : 'dj'); });

if (DEMO) { T.title = 'Ember Season'; T.artist = 'Halde'; T.real = true; T.prev = TR[1]; media = { pos: 42, dur: 216, at: performance.now(), playing: true }; paint(); }
applyColors(); initGL(); setDesign(design); onMode('standard');
if (!G) say('Plasma core needs graphics acceleration, which is turned off on this PC. DJ booth still works.');
if (!DEMO) startAudio();
requestAnimationFrame(frame);
