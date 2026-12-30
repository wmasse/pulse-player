// DJ booth design: two decks, a mixer and a scrolling sound wave.
const DES = [];
function knob(c, x, y, r, ang, col) {
  for (let i = 0; i < 11; i++) { const a = -2.3 + i * .46 - Math.PI / 2; c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x + Math.cos(a) * (r + 6) - 1, y + Math.sin(a) * (r + 6) - 1, 2, 2); }
  const g = c.createRadialGradient(x - r * .3, y - r * .4, 1, x, y, r); g.addColorStop(0, '#5a5a62'); g.addColorStop(1, '#17171b');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke();
  const a = ang - Math.PI / 2; c.strokeStyle = col; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath();
  c.moveTo(x + Math.cos(a) * r * .35, y + Math.sin(a) * r * .35); c.lineTo(x + Math.cos(a) * r * .88, y + Math.sin(a) * r * .88); c.stroke(); c.lineCap = 'butt';
}

/* 9. DJ booth */
function deck(c, A, x, y, r, rot, T, live, gain = 1) {
  let g = c.createRadialGradient(x, y, r, x, y, r + 30); g.addColorStop(0, '#26262b'); g.addColorStop(1, '#121215'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r + 28, 0, TAU); c.fill();
  c.lineWidth = 5;
  const mark = Math.floor((((rot / TAU) % 1) + 1) % 1 * 48);
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * TAU - Math.PI / 2, m = Math.abs(i / 48 * 2 - 1), v = live ? fs(A, m) : 0;
    c.strokeStyle = i === mark ? '#fff' : live ? rgb(pal(T, m), clamp((.12 + v * .88) * gain)) : rgb(T.c[2], (i % 12 === 0 && A.beat < .5) ? .8 : .12);
    c.beginPath(); c.arc(x, y, r + 18, a + .012, a + TAU / 48 - .012); c.stroke();
  }
  g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, '#9a9aa2'); g.addColorStop(.5, '#3c3c42'); g.addColorStop(1, '#84848c'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r + 8, 0, TAU); c.fill();
  vinyl(c, x, y, r, rot, T, r * .36, -.7);
}
DES.push({
  fam: 'vinyl', name: 'DJ booth',
  desc: 'Two decks and a mixer. The playing deck spins inside a ring of lights, the next album waits on deck B, and a colour-coded sound wave scrolls across the top with a mark on every beat.',
  tags: ['Scrolling sound wave', 'Next track on deck B', 'Live mixer meters'],
  init(S) { S.h = []; S.acc = 0; S.rot = 0; S.rotB = 0; S.vB = 0; S.kf = false; },
  tick(A, S) {
    if (A.onBeat) S.kf = true; S.acc += A.dt;
    while (S.acc > .02) { S.acc -= .02; S.h.push({ b: A.bass, m: A.mid, t: A.treb, k: S.kf, n: A.beatN }); S.kf = false; if (S.h.length > 400) S.h.shift(); }
    if (A.playing && S.ui.drag !== 'deckA') S.rot += A.dt * 3.49;
    if (S.ui.drag !== 'deckB') { S.rotB += S.vB * A.dt; S.vB *= Math.exp(-A.dt * 1.5); }
  },
  draw(c, A, S, T) {
    const [c0, c1, c2] = T.c, T2 = T.prev || TR[0];
    c.fillStyle = '#09090b'; c.fillRect(0, 0, W, H);
    c.textAlign = 'left'; c.fillStyle = rgb(c0); c.font = `700 13px ${FD}`; c.fillText('A', 34, 24);
    c.fillStyle = '#fff'; c.font = `600 14px ${FD}`; c.fillText(`${T.title}  ·  ${T.artist}`.slice(0, 70), 52, 24);
    c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.55)'; c.font = `12px ${FB}`; c.fillText(`${fmt(A.prog * A.len)} / ${fmt(A.len)}`, 926, 24);
    rr(c, 30, 34, 900, 96, 8); c.fillStyle = '#040405'; c.fill(); c.save(); c.clip();
    const n = S.h.length, mid = 82, px = 872, wz = .4 + S.ui.fx[1] * 1.2;
    for (let i = 0; i < n; i++) {
      const o = S.h[i], x = px - (n - 1 - i) * 2.1;
      if (o.k) { c.fillStyle = o.n % 4 === 0 ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.16)'; c.fillRect(x, 34, 1, 96); if (o.n % 4 === 0) { c.beginPath(); c.moveTo(x - 4, 34); c.lineTo(x + 5, 34); c.lineTo(x + .5, 41); c.fill(); } }
      let h = o.b * 44 * wz; c.fillStyle = rgb(c0, .95); c.fillRect(x, mid - h, 1.6, h * 2);
      h = o.m * 28 * wz; c.fillStyle = rgb(c1, .95); c.fillRect(x, mid - h, 1.6, h * 2);
      h = o.t * 14 * wz; c.fillStyle = 'rgba(255,255,255,.95)'; c.fillRect(x, mid - h, 1.6, h * 2);
    }
    c.fillStyle = '#fff'; c.fillRect(px + 2, 34, 2, 96); c.restore();
    c.fillStyle = 'rgba(255,255,255,.45)'; c.font = `600 9px ${FB}`; c.textAlign = 'left'; c.fillText('LIVE', px + 12, 86);
    let g = c.createLinearGradient(0, 146, 0, 526); g.addColorStop(0, '#202024'); g.addColorStop(1, '#131316'); rr(c, 20, 146, 920, 380, 14); c.fillStyle = g; c.fill();
    const lg = .3 + S.ui.fx[0] * 1.4; deck(c, A, 205, 336, 128, S.rot, T, true, lg); deck(c, A, 755, 336, 128, S.rotB, T2, false, lg);
    c.textAlign = 'center'; c.font = `600 10px ${FB}`; c.fillStyle = rgb(c0); c.fillText(A.playing ? 'DECK A  ·  PLAYING' : 'DECK A  ·  PAUSED', 205, 514);
    c.fillStyle = `rgba(255,255,255,${A.beat < .5 ? .8 : .3})`; c.fillText(T.prev ? `DECK B  ·  LAST PLAYED: ${T2.title.toUpperCase().slice(0, 22)}` : 'DECK B  ·  READY', 755, 514);
    // mixer
    rr(c, 388, 160, 184, 352, 10); c.fillStyle = '#0c0c0e'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1; c.stroke();
    rr(c, 412, 172, 136, 38, 5); c.fillStyle = '#020203'; c.fill();
    c.fillStyle = rgb(c0); c.font = `700 22px ${FD}`; c.fillText(`${A.bpm}`, 466, 199); c.font = `600 10px ${FB}`; c.fillStyle = 'rgba(255,255,255,.5)'; c.fillText('BPM', 518, 197);
    for (let i = 0; i < 4; i++) { c.fillStyle = (A.beatN % 4) === i ? (i ? rgb(c0) : '#fff') : 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(444 + i * 24, 226, 5, 0, TAU); c.fill(); }
    const lv = [clamp(A.energy * .8 + A.kick * .3), .06];
    [455, 493].forEach((x, ch) => {
      for (let j = 0; j < 14; j++) {
        const on = j < Math.round(lv[ch] * 14); c.fillStyle = on ? rgb(j > 11 ? [255, 70, 60] : j > 8 ? c1 : c0) : 'rgba(255,255,255,.07)'; c.fillRect(x, 416 - j * 12, 14, 9);
      }
    });
    const KL = ['HI', 'MID', 'LOW'], FL = ['LIGHTS', 'WAVE', 'COLOR'];
    for (let i = 0; i < 3; i++) {
      knob(c, 418, 270 + i * 56, 15, -2.3 + S.ui.eq[i] * 4.6, rgb(c0)); knob(c, 542, 270 + i * 56, 15, -2.3 + S.ui.fx[i] * 4.6, '#fff');
      c.font = `600 8px ${FB}`; c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(KL[i], 418, 302 + i * 56); c.fillText(FL[i], 542, 302 + i * 56);
    }
    c.fillStyle = '#020203'; rr(c, 414, 462, 132, 8, 4); c.fill();
    const fx = 420 + S.ui.xf * 110;
    c.font = `700 9px ${FB}`; c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText('A', 404, 469); c.fillText('B', 556, 469); g = c.createLinearGradient(0, 450, 0, 482); g.addColorStop(0, '#d8d8de'); g.addColorStop(1, '#6c6c74'); c.fillStyle = g; rr(c, fx, 451, 18, 30, 3); c.fill();
    c.fillStyle = '#111'; c.fillRect(fx + 8, 453, 2, 26);
    [[48, S.ui.vol, 'VOL'], [912, S.ui.react, 'REACT']].forEach(([x, v, lb]) => {
      const hy = 246 + (1 - v) * 180; c.fillStyle = '#020203'; rr(c, x - 3, 236, 6, 200, 3); c.fill();
      c.fillStyle = rgb(c0, .85); rr(c, x - 3, hy, 6, 436 - hy, 3); c.fill(); c.fillStyle = '#d4d4dc'; rr(c, x - 11, hy - 6, 22, 12, 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,.55)'; c.font = `600 8px ${FB}`; c.textAlign = 'center'; c.fillText(lb, x, 452);
    });
  }
});

