// Shared drawing helpers, a demo beat (used only when PC sound cannot be captured), and fallback covers.
const TAU = Math.PI * 2, W = 960, H = 540;
const $ = id => document.getElementById(id);
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const WHITE = [255, 255, 255];
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
function n2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = hash(i + j * 57), b = hash(i + 1 + j * 57), c = hash(i + (j + 1) * 57), d = hash(i + 1 + (j + 1) * 57);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
const gs = (x, m, s) => Math.exp(-((x - m) * (x - m)) / (2 * s * s));
const pal = (T, t) => { t = clamp(t) * 2; return t < 1 ? mix(T.c[0], T.c[1], t) : mix(T.c[1], T.c[2], t - 1); };
function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }

/* ---------- audio features every design reads ---------- */
const A = {
  F: new Float32Array(96),   // spectrum, bass -> treble, 0..1
  Wv: new Float32Array(256), // waveform, -1..1
  bass: 0, mid: 0, treb: 0, energy: 0, kick: 0, snare: 0, hat: 0,
  beat: 0, beatN: 0, onBeat: false, t: 0, dt: 0, prog: 0, len: 216, bpm: 118, real: false
};
const fs = (A, x) => { const p = clamp(x) * 95, i = p | 0, f = p - i; return A.F[i] * (1 - f) + A.F[Math.min(i + 1, 95)] * f; };

let ph = 0;
const BASSN = [0, 0, 3, 0, 5, 0, 3, 7], LEAD = [0, 4, 7, 11, 7, 4, 12, 7, 0, 3, 7, 10, 7, 3, 12, 10];
function simAudio(dt) {
  const amt = 1; A.bpm = 118;
  const prev = Math.floor(ph); ph += dt * A.bpm / 60;
  const n = Math.floor(ph), b = ph - n, sec = Math.floor(ph / 16) % 4, kickOn = sec !== 2, drop = sec === 3;
  A.onBeat = n !== prev && kickOn; A.beatN = n; A.beat = b;
  const kick = kickOn ? Math.exp(-b * 6) : 0, snare = (n % 2 === 1 && sec !== 2) ? Math.exp(-b * 8) : 0;
  const hat = Math.exp(-((ph * (drop ? 4 : 2)) % 1) * 9) * (sec === 0 ? .5 : .8);
  const bi = Math.floor(ph * 2) % 8, bassEnv = (sec === 2 ? .35 : 1) * (1 - kick * .6) * Math.exp(-((ph * 2) % 1) * 1.5);
  const bn = .035 + BASSN[bi] * .006;
  const li = Math.floor(ph * 4) % 16, lead = (sec === 0 ? 0 : 1) * Math.exp(-((ph * 4) % 1) * 3.5), lp = .3 + LEAD[li] * .022;
  const pad = sec === 2 ? 1 : .4, rise = sec === 2 ? (ph % 16) / 16 : 0;
  for (let i = 0; i < 96; i++) {
    const x = i / 95;
    let v = kick * Math.exp(-x * 16) * 1.15 + bassEnv * gs(x, bn, .022) * .95 + snare * (gs(x, .36, .16) * .65 + .12)
      + hat * clamp((x - .62) / .3) * .75 * (.6 + .4 * Math.random())
      + lead * (gs(x, lp, .018) * .85 + gs(x, lp * 1.5, .018) * .4)
      + pad * gs(x, .2 + .05 * Math.sin(A.t * .7), .09) * .35 + rise * gs(x, .3 + rise * .6, .06) * .9 + Math.random() * .04;
    v = clamp(v * amt * (drop ? 1.12 : 1), 0, 1.25);
    A.F[i] += (v - A.F[i]) * (v > A.F[i] ? .55 : .16);
  }
  for (let j = 0; j < 256; j++) {
    const u = j / 255;
    A.Wv[j] = clamp((Math.sin(u * TAU * (2 + BASSN[bi] * .35) + A.t * 9) * bassEnv * .45 + Math.sin(u * TAU * 1.2) * kick * .6
      + (Math.random() - .5) * (snare * .7 + hat * .25) + Math.sin(u * TAU * (8 + LEAD[li]) + A.t * 20) * lead * .28) * amt, -1, 1);
  }
  A.kick = kick * Math.min(1, amt); A.snare = snare; A.hat = hat; A.prog = (ph % 128) / 128; A.len = 216;
}

function bands() {
  let b = 0, m = 0, t = 0;
  for (let i = 0; i < 96; i++) { const v = A.F[i]; if (i < 10) b += v; else if (i < 50) m += v; else t += v; }
  A.bass = clamp(b / 10 * 1.3); A.mid = clamp(m / 40 * 2.2); A.treb = clamp(t / 46 * 2.5);
  A.energy = clamp((A.bass + A.mid + A.treb) / 2.2);
}

/* ---------- four invented albums, each with its own cover and colors ---------- */
const TR = [
  { title: 'Ember Season', artist: 'Halde', c: [[255, 107, 53], [255, 196, 84], [206, 52, 104], [58, 18, 50]] },
  { title: 'Tidal Glass', artist: 'Mirelle Oda', c: [[64, 224, 208], [84, 140, 255], [158, 104, 255], [10, 26, 58]] },
  { title: 'Night Orchard', artist: 'Kvlt Garden', c: [[255, 60, 172], [184, 255, 72], [124, 84, 255], [28, 10, 40]] },
  { title: 'Paper Moon Radio', artist: 'The Lowlights', c: [[240, 236, 224], [232, 58, 70], [122, 134, 156], [26, 26, 32]] }
];
function makeArt(T, k) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'), [a, b, d, e] = T.c;
  if (k === 0) {
    let g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, rgb(e)); g.addColorStop(.6, rgb(d)); g.addColorStop(1, rgb(a)); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.fillStyle = rgb(b); c.beginPath(); c.arc(256, 250, 130, 0, TAU); c.fill();
    c.fillStyle = rgb(d); for (let i = 0; i < 6; i++) c.fillRect(110, 262 + i * 22, 292, 3 + i * 2.5);
    for (let l = 0; l < 3; l++) { c.fillStyle = rgb(mix(e, a, l * .18)); c.beginPath(); c.moveTo(0, 512); for (let x = 0; x <= 512; x += 8) c.lineTo(x, 360 + l * 46 + Math.sin(x * .012 + l * 2) * 26 + Math.sin(x * .031 + l) * 9); c.lineTo(512, 512); c.fill(); }
  } else if (k === 1) {
    let g = c.createLinearGradient(0, 0, 512, 512); g.addColorStop(0, rgb(e)); g.addColorStop(1, rgb(mix(e, b, .55))); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.fillStyle = rgb(d, .85); c.beginPath(); c.arc(330, 190, 120, 0, TAU); c.fill();
    c.lineWidth = 5; for (let i = 0; i < 12; i++) { c.strokeStyle = rgb(a, .9 - i * .065); c.beginPath(); c.arc(190, 330, 26 + i * 26, 0, TAU); c.stroke(); }
    g = c.createLinearGradient(0, 512, 512, 0); g.addColorStop(.42, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.28)'); g.addColorStop(.58, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  } else if (k === 2) {
    c.fillStyle = rgb(e); c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const r = 6 + 22 * Math.abs(Math.sin(x * .9 + y * .6)); c.fillStyle = rgb((x + y) % 3 ? a : d); c.beginPath(); c.arc(40 + x * 62, 40 + y * 62, r, 0, TAU); c.fill(); }
    c.save(); c.translate(256, 256); c.rotate(-.7); c.fillStyle = rgb(b); c.fillRect(-400, -26, 800, 52); c.restore();
  } else {
    c.fillStyle = rgb(a); c.fillRect(0, 0, 512, 512);
    c.fillStyle = rgb(e); c.beginPath(); c.arc(220, 250, 165, 0, TAU); c.fill();
    c.fillStyle = rgb(b); c.beginPath(); c.arc(372, 150, 62, 0, TAU); c.fill();
    c.fillStyle = rgb(d); for (let i = 0; i < 5; i++) c.fillRect(60 + i * 84, 440, 56, 14);
    c.strokeStyle = rgb(a); c.lineWidth = 3; for (let i = 1; i < 6; i++) { c.beginPath(); c.arc(220, 250, i * 26, 0, TAU); c.stroke(); }
  }
  const im = c.getImageData(0, 0, 512, 512), px = im.data;
  for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - .5) * 22; px[i] += n; px[i + 1] += n; px[i + 2] += n; }
  c.putImageData(im, 0, 0); return cv;
}
TR.forEach((T, i) => T.art = makeArt(T, i));

/* ---------- shared drawing parts ---------- */
const GROOVE = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
  for (let r = 252; r > 84; r -= 1.5) {
    const gapBand = (r % 44) < 3; c.strokeStyle = gapBand ? 'rgba(0,0,0,.8)' : `rgba(255,255,255,${.015 + Math.random() * .06})`;
    c.lineWidth = gapBand ? 2 : 1; c.beginPath(); c.arc(256, 256, r, 0, TAU); c.stroke();
  }
  c.strokeStyle = 'rgba(255,255,255,.1)'; c.lineWidth = 2; c.beginPath(); c.arc(256, 256, 254, 0, TAU); c.stroke();
  return cv;
})();
const SCAN = (() => { const cv = document.createElement('canvas'); cv.width = 1; cv.height = 3; const c = cv.getContext('2d'); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, 0, 1, 1); return cv; })();
function disc(c, img, x, y, r, rot = 0) { c.save(); c.translate(x, y); c.rotate(rot); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip(); c.drawImage(img, -r, -r, r * 2, r * 2); c.restore(); }
function sheen(c, x, y, r, ang, k = 1) {
  if (!c.createConicGradient) return;
  const g = c.createConicGradient(ang, x, y), w = (a) => `rgba(255,255,255,${a * k})`;
  g.addColorStop(0, w(0)); g.addColorStop(.06, w(.17)); g.addColorStop(.13, w(0)); g.addColorStop(.5, w(0)); g.addColorStop(.56, w(.12)); g.addColorStop(.63, w(0)); g.addColorStop(1, w(0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
function vinyl(c, x, y, r, rot, T, lr, sh = -.6) {
  c.fillStyle = '#08080a'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(GROOVE, -r, -r, r * 2, r * 2); c.restore();
  sheen(c, x, y, r, sh);
  c.fillStyle = '#060607'; c.beginPath(); c.arc(x, y, lr + r * .03, 0, TAU); c.fill();
  disc(c, T.art, x, y, lr, rot);
  c.fillStyle = '#d6d6da'; c.beginPath(); c.arc(x, y, Math.max(2.5, lr * .07), 0, TAU); c.fill();
}
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const FD = '"Bricolage Grotesque",system-ui,sans-serif', FB = '"Instrument Sans",system-ui,sans-serif';
function hud(c, A, T, x, y, o = {}) {
  const al = o.al || 'left', w = o.w || 230; c.save(); c.textAlign = al; c.textBaseline = 'alphabetic';
  let tx = x;
  if (o.art) { const s = 58; rr(c, x, y - 22, s, s, 6); c.save(); c.clip(); c.drawImage(T.art, x, y - 22, s, s); c.restore(); tx = x + s + 14; }
  c.fillStyle = '#fff'; c.font = `600 22px ${FD}`; c.fillText(T.title, tx, y);
  c.font = `15px ${FB}`; c.fillStyle = 'rgba(255,255,255,.66)'; c.fillText(T.artist, tx, y + 21);
  const bx = al === 'left' ? tx : al === 'center' ? tx - w / 2 : tx - w;
  c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(bx, y + 32, w, 3); c.fillStyle = rgb(T.c[0]); c.fillRect(bx, y + 32, w * A.prog, 3);
  c.font = `12px ${FB}`; c.fillStyle = 'rgba(255,255,255,.5)'; c.textAlign = 'left'; c.fillText(`${fmt(A.prog * A.len)} / ${fmt(A.len)}`, bx + w + 10, y + 37);
  c.restore();
}
function shade(c, y0 = 380) { const g = c.createLinearGradient(0, y0, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)'); c.fillStyle = g; c.fillRect(0, y0, W, H - y0); }
