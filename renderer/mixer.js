// Pulse Player DJ mixer: two real decks for the music files on this PC, plus Spotify as a live deck.
// Sound path of a deck: song -> EQ (low, mid, high) -> filter -> echo and reverb -> volume fader -> crossfader -> master.
window.MXUI = (() => {
  const ac = new AudioContext({ latencyHint: 'interactive' });
  const master = ac.createGain(), comp = ac.createDynamicsCompressor(), recOut = ac.createMediaStreamDestination();
  comp.threshold.value = -2; comp.knee.value = 4; comp.ratio.value = 12; comp.attack.value = .003; comp.release.value = .15;
  master.connect(comp); comp.connect(ac.destination); comp.connect(recOut);
  const impulse = (() => {
    const n = Math.round(ac.sampleRate * 2.4), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    return b;
  })();
  const ramp = (p, v, t = .015) => p.setTargetAtTime(v, ac.currentTime, t);
  const frac = x => x - Math.floor(x);
  let xf = .5, xfAnim = null, volLinked = false;

  /* ---------- finding the speed (BPM) and the first beat of a song ---------- */
  function analyze(buf) {
    const sr = buf.sampleRate, d = buf.getChannelData(0), fps = 200, hop = Math.round(sr / fps);
    const from = Math.min(Math.floor(d.length * .1), sr * 20), frames = Math.min(Math.floor((d.length - from) / hop), fps * 70);
    if (frames < fps * 8) return { bpm: 0, first: 0 };
    const flux = new Float32Array(frames); let prev = 0;
    for (let i = 0; i < frames; i++) { let s = 0; const o = from + i * hop; for (let j = 0; j < hop; j += 2) s += d[o + j] * d[o + j]; const e = Math.sqrt(s); flux[i] = Math.max(0, e - prev); prev = e; }
    const maxLag = Math.ceil(fps * 60 / 70 * 4) + 2, acf = new Float32Array(maxLag);
    for (let l = 20; l < maxLag; l++) { let s = 0; for (let i = 0; i + l < frames; i += 1) s += flux[i] * flux[i + l]; acf[l] = s / (frames - l); }
    const at = l => { const i = l | 0, f = l - i; return i + 1 < maxLag ? acf[i] * (1 - f) + acf[i + 1] * f : 0; };
    let best = 0, bpm = 0;
    for (let b = 78; b <= 178; b += .1) { const lag = fps * 60 / b, s = at(lag) + at(lag * 2) + .6 * at(lag * 3) + .6 * at(lag * 4); if (s > best) { best = s; bpm = b; } }
    if (Math.abs(bpm - Math.round(bpm)) < .16) bpm = Math.round(bpm); else bpm = Math.round(bpm * 10) / 10;
    const per = fps * 60 / bpm; let bo = 0, bs = -1;
    for (let o = 0; o < per; o++) { let s = 0; for (let k = 0; ; k++) { const i = Math.round(o + k * per); if (i >= frames) break; s += flux[i]; } if (s > bs) { bs = s; bo = o; } }
    const bd = 60 / bpm; let first = (from / sr + bo / fps) % bd;
    return { bpm, first };
  }
  function peaksOf(buf, n = 1100) {
    const d = buf.getChannelData(0), step = d.length / n, out = new Float32Array(n); let mx = .01;
    for (let i = 0; i < n; i++) { let m = 0; const a = Math.floor(i * step), b = Math.floor((i + 1) * step); for (let j = a; j < b; j += 16) { const v = Math.abs(d[j]); if (v > m) m = v; } out[i] = m; if (m > mx) mx = m; }
    for (let i = 0; i < n; i++) out[i] /= mx;
    return out;
  }

  function detailOf(buf, rate = 150) {             // loudness 150 times a second, for the scrolling wave
    const d = buf.getChannelData(0), step = buf.sampleRate / rate, n = Math.floor(d.length / step), out = new Float32Array(n); let mx = .01;
    for (let i = 0; i < n; i++) { let m = 0; const a = Math.floor(i * step); for (let j = a; j < a + step; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; } out[i] = m; if (m > mx) mx = m; }
    for (let i = 0; i < n; i++) out[i] /= mx;
    return out;
  }
  // Key lock: shifts the pitch back after a speed change, using two delay lines that cross-fade (a classic "jungle" shifter).
  function pitchShifter() {
    const DT = .1, FT = .05, BT = .1, sr = ac.sampleRate, n = Math.round(sr * BT), nf = Math.round(sr * FT);
    const mkRamp = up => { const b = ac.createBuffer(1, n * 2, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = up ? (n - i) / n : i / n; return b; };
    const fadeB = ac.createBuffer(1, n * 2, sr), fd = fadeB.getChannelData(0);
    for (let i = 0; i < nf; i++) { fd[i] = Math.sqrt(i / nf); fd[n - 1 - i] = Math.sqrt(i / nf); } for (let i = nf; i < n - nf; i++) fd[i] = 1;
    const input = ac.createGain(), output = ac.createGain(), t = ac.currentTime + .05;
    const src = (b, off) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(t + off); return s; };
    const downG = ac.createGain(), upG = ac.createGain(), depth = [ac.createGain(), ac.createGain()]; downG.gain.value = 0; upG.gain.value = 0;
    [0, 1].forEach(i => {
      const dl = ac.createDelay(1), mx = ac.createGain(); mx.gain.value = 0; dl.delayTime.value = 0;
      const dn = src(mkRamp(false), i * BT), up = src(mkRamp(true), i * BT), g1 = ac.createGain(), g2 = ac.createGain();
      dn.connect(g1); g1.connect(depth[i]); up.connect(g2); g2.connect(depth[i]); downG.connect(g1.gain); upG.connect(g2.gain); g1.gain.value = 0; g2.gain.value = 0;
      depth[i].gain.value = 0; depth[i].connect(dl.delayTime); src(fadeB, i * BT).connect(mx.gain);
      input.connect(dl); dl.connect(mx); mx.connect(output);
    });
    const one = ac.createConstantSource(); one.offset.value = 1; one.start(); one.connect(downG); one.connect(upG);
    return { input, output, setRatio(q) { const m = Math.min(.5, Math.abs(q - 1)); ramp(upG.gain, q > 1 ? 1 : 0, .01); ramp(downG.gain, q > 1 ? 0 : 1, .01); depth.forEach(g => ramp(g.gain, DT * m, .01)); } };
  }
  // Sampler: short sounds made on the spot and played over the mix.
  const sampOut = ac.createGain(); sampOut.gain.value = .6; sampOut.connect(master);
  const noiseBuf = (() => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const shape = (peak, dur, attack = .005) => { const t = ac.currentTime, g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setValueAtTime(peak, t + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(sampOut); return g; };
  const osc = (type, dur, into, f) => { const o = ac.createOscillator(); o.type = type; f(o.frequency, ac.currentTime); o.connect(into); o.start(); o.stop(ac.currentTime + dur + .05); return o; };
  const noise = (dur, into) => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.connect(into); s.start(); s.stop(ac.currentTime + dur + .05); };
  const SAMPLES = [
    ['AIR HORN', 'The classic DJ air horn.', () => { const g = shape(.3, .9); const lp = ac.createBiquadFilter(); lp.frequency.value = 2600; lp.connect(g); [370, 466, 554].forEach(f => osc('sawtooth', .9, lp, (p, t) => { p.setValueAtTime(f * 1.04, t); p.exponentialRampToValueAtTime(f, t + .08); p.setValueAtTime(f, t + .6); p.exponentialRampToValueAtTime(f * .88, t + .9); })); }],
    ['SIREN', 'A rising and falling siren.', () => { const g = shape(.25, 1.6, .05); osc('square', 1.6, g, (p, t) => { p.setValueAtTime(600, t); for (let i = 0; i < 4; i++) { p.linearRampToValueAtTime(1300, t + i * .4 + .2); p.linearRampToValueAtTime(600, t + i * .4 + .4); } }); }],
    ['LASER', 'A falling laser zap.', () => { const g = shape(.35, .4); osc('sawtooth', .4, g, (p, t) => { p.setValueAtTime(3200, t); p.exponentialRampToValueAtTime(90, t + .38); }); }],
    ['CLAP', 'A hand clap.', () => { const g = shape(.7, .22, .002); const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = .8; bp.connect(g); noise(.22, bp); }],
    ['KICK', 'A deep kick drum.', () => { const g = shape(.9, .35, .002); osc('sine', .35, g, (p, t) => { p.setValueAtTime(160, t); p.exponentialRampToValueAtTime(42, t + .16); }); }],
    ['RISER', 'A build-up that rises for four beats. Press it one bar before a drop.', () => { const dur = clamp(240 / ((dA.isPlaying && dA.liveBpm) || (dB.isPlaying && dB.liveBpm) || 120), 1.2, 4), t = ac.currentTime; const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.4, t + dur * .95); g.gain.linearRampToValueAtTime(0, t + dur); g.connect(sampOut); const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2; bp.frequency.setValueAtTime(200, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur); bp.connect(g); noise(dur, bp); osc('sawtooth', dur, g, (p, tt) => { p.setValueAtTime(110, tt); p.exponentialRampToValueAtTime(880, tt + dur); }).disconnect(); }]
  ];

  /* ---------- one deck ---------- */
  class Deck {
    constructor(id, kind) {
      this.id = id; this.kind = kind;                 // 'none', 'file' or 'spotify'
      const N = this.n = { in: ac.createGain(), low: ac.createBiquadFilter(), mid: ac.createBiquadFilter(), high: ac.createBiquadFilter(), filt: ac.createBiquadFilter(),
        echoSend: ac.createGain(), delay: ac.createDelay(1.5), fb: ac.createGain(), revSend: ac.createGain(), rev: ac.createConvolver(), fader: ac.createGain(), xf: ac.createGain(), meter: ac.createAnalyser() };
      N.low.type = 'lowshelf'; N.low.frequency.value = 220; N.mid.type = 'peaking'; N.mid.frequency.value = 1000; N.mid.Q.value = .6; N.high.type = 'highshelf'; N.high.frequency.value = 3500;
      N.filt.type = 'lowpass'; N.filt.frequency.value = 22000; N.echoSend.gain.value = 0; N.revSend.gain.value = 0; N.fb.gain.value = .5; N.delay.delayTime.value = .375; N.rev.buffer = impulse; N.meter.fftSize = 256;
this.sh = pitchShifter(); N.dry = ac.createGain(); N.wet = ac.createGain(); N.wet.gain.value = 0;
      N.in.connect(N.dry); N.dry.connect(N.low); N.in.connect(this.sh.input); this.sh.output.connect(N.wet); N.wet.connect(N.low);
      N.flSend = ac.createGain(); N.flSend.gain.value = 0; N.flDelay = ac.createDelay(.05); N.flDelay.delayTime.value = .004; N.flFb = ac.createGain(); N.flFb.gain.value = .65;
      N.flLfo = ac.createOscillator(); N.flLfo.frequency.value = .3; N.flDepth = ac.createGain(); N.flDepth.gain.value = .0025; N.flLfo.connect(N.flDepth); N.flDepth.connect(N.flDelay.delayTime); N.flLfo.start();
      N.filt.connect(N.flSend); N.flSend.connect(N.flDelay); N.flDelay.connect(N.flFb); N.flFb.connect(N.flDelay); N.flDelay.connect(N.fader);
      N.low.connect(N.mid); N.mid.connect(N.high); N.high.connect(N.filt); N.filt.connect(N.fader);
      N.filt.connect(N.echoSend); N.echoSend.connect(N.delay); N.delay.connect(N.fb); N.fb.connect(N.delay); N.delay.connect(N.fader);
      N.filt.connect(N.revSend); N.revSend.connect(N.rev); N.rev.connect(N.fader);
      N.fader.connect(N.xf); N.fader.connect(N.meter); N.xf.connect(master);
      this.eq = [.5, .5, .5]; this.filterV = .5; this.fader = 1; this.fxAmt = .5; this.echoOn = false; this.revOn = false; this.flOn = false;
      this.reset(); this.td = new Float32Array(256); this.level = 0;
    }
    reset() { this.stopNode(); this.buffer = null; this.peaks = null; this.bpm = 0; this.first = 0; this.rate = 1; this.offset = 0; this.playing = false; this.loop = null; this.cue = 0; this.cues = [null, null, null, null]; this.title = ''; this.synced = false; this.wave = null; this.detail = null; this.keylock = false; this.braking = false; this.applyKey(); }
    get isSpotify() { return this.kind === 'spotify'; }
    get mixable() { return this.kind === 'file' || (this.isSpotify && cable.on); }   // can the EQ, filter and effects change its sound?
    get bd() { return this.bpm ? 60 / this.bpm : .5; }
    get dur() { return this.isSpotify ? (media.dur || 0) : this.buffer ? this.buffer.duration : 0; }
    get isPlaying() { return this.isSpotify ? media.playing : this.playing; }
    get liveBpm() { return this.isSpotify ? (media.playing ? A.bpm : 0) : this.bpm * this.rate; }
    pos() {
      if (this.isSpotify) return songClock();
      if (!this.playing) return this.offset;
      let p = this.offset + (ac.currentTime - this.anchor) * this.rate;
      if (this.loop && p >= this.loop.end) p = this.loop.start + (p - this.loop.start) % (this.loop.end - this.loop.start);
      return Math.min(p, this.dur);
    }
    stopNode() { if (this.node) { const s = this.node; this.node = null; try { s.stop(); } catch { } s.disconnect(); } }
    startNode() {
      this.stopNode(); const s = ac.createBufferSource(); s.buffer = this.buffer; s.playbackRate.value = this.rate;
      if (this.loop) { s.loop = true; s.loopStart = this.loop.start; s.loopEnd = this.loop.end; }
      s.connect(this.n.in); s.onended = () => { if (this.node === s) { this.node = null; this.playing = false; this.offset = this.dur; } };
      s.start(0, clamp(this.offset, 0, Math.max(0, this.dur - .02))); this.anchor = ac.currentTime; this.node = s;
    }
    play() {
      if (this.isSpotify) { if (!media.playing) player.control('toggle'); return; }
      if (this.kind !== 'file' || this.playing) return;
      if (ac.state !== 'running') ac.resume();
      if (this.offset >= this.dur - .05) this.offset = 0;
      this.playing = true; this.startNode();
    }
    pause() {
      if (this.isSpotify) { if (media.playing) player.control('toggle'); return; }
      if (!this.playing) return; this.offset = this.pos(); this.playing = false; this.stopNode();
    }
    toggle() { this.isPlaying ? this.pause() : this.play(); }
    seek(t) {
      t = clamp(t, 0, Math.max(0, this.dur - .05));
      if (this.isSpotify) { media.pos = t; media.at = performance.now(); player.control('seek ' + t.toFixed(2)); return; }
      if (this.kind !== 'file') return;
      if (this.loop && (t < this.loop.start || t >= this.loop.end)) this.loop = null;
      this.offset = t; if (this.playing) this.startNode();
    }
    setRate(r) {
      if (this.kind !== 'file') return; r = clamp(r, .5, 2);
      this.offset = this.pos(); this.anchor = ac.currentTime; this.rate = r; if (this.node) this.node.playbackRate.value = r;
      this.fxTime(); this.applyKey();
    }
    quant(t) { return this.bpm ? this.first + Math.round((t - this.first) / this.bd) * this.bd : t; }
    setLoop(beats) {
      if (this.kind !== 'file') return;
      if (this.loop && this.loop.n === beats) { this.offset = this.pos(); this.anchor = ac.currentTime; this.loop = null; if (this.node) this.node.loop = false; return; }
      const p = this.pos(), start = this.bpm ? this.first + Math.floor((p - this.first) / this.bd + .02) * this.bd : p, len = beats * this.bd;
      this.offset = start + (p - start) % len; this.loop = { start, end: start + len, n: beats }; if (this.playing) this.startNode();
    }
    jump(beats) { this.seek(this.pos() + beats * this.bd); }
    grain(t) {                                           // a short burst of sound while the platter is dragged
      if (this.kind !== 'file') return; this.offset = clamp(t, 0, this.dur - .1);
      const s = ac.createBufferSource(); s.buffer = this.buffer; s.connect(this.n.in); s.start(0, this.offset, .09);
    }
    setKeylock(on) { this.keylock = on && this.kind === 'file'; this.applyKey(); }
    applyKey() {                                           // key lock only has work to do when the speed is changed
      const on = this.keylock && Math.abs(this.rate - 1) > .002; ramp(this.n.dry.gain, on ? 0 : 1, .02); ramp(this.n.wet.gain, on ? 1 : 0, .02); if (on) this.sh.setRatio(1 / this.rate);
    }
    brake() {                                              // slows to a stop like a turntable being switched off
      if (this.isSpotify) return this.pause();
      if (!this.playing || this.braking || !this.node) return;
      const T0 = .8, p0 = this.pos(), r = this.rate, t = ac.currentTime; this.braking = true;
      this.node.playbackRate.setValueAtTime(r, t); this.node.playbackRate.linearRampToValueAtTime(.001, t + T0);
      setTimeout(() => { this.braking = false; if (!this.playing) return; this.playing = false; this.stopNode(); this.offset = Math.min(this.dur, p0 + T0 * r / 2); }, T0 * 1000);
    }
    applyEq() {
      const db = v => v < .5 ? (v - .5) * 2 * 36 : (v - .5) * 2 * 8;
      ramp(this.n.high.gain, db(this.eq[0])); ramp(this.n.mid.gain, db(this.eq[1])); ramp(this.n.low.gain, db(this.eq[2]));
    }
    applyFilter() {
      const v = this.filterV * 2 - 1, f = this.n.filt;        // left of the middle cuts the highs, right cuts the lows
      if (Math.abs(v) < .04) { f.type = 'lowpass'; ramp(f.frequency, 22000); ramp(f.Q, .7); }
      else if (v < 0) { f.type = 'lowpass'; ramp(f.frequency, 18000 * Math.pow(.012, -v)); ramp(f.Q, 1 + -v * 3); }
      else { f.type = 'highpass'; ramp(f.frequency, 30 * Math.pow(200, v)); ramp(f.Q, 1 + v * 3); }
    }
    applyFx() { ramp(this.n.echoSend.gain, this.echoOn ? this.fxAmt * .9 : 0, .03); ramp(this.n.revSend.gain, this.revOn ? this.fxAmt * 1.1 : 0, .03); ramp(this.n.flSend.gain, this.flOn ? .45 + this.fxAmt * .5 : 0, .03); }
    fxTime() { const b = this.liveBpm || 120; ramp(this.n.delay.delayTime, clamp(60 / b * .75, .12, 1.2), .05); }
    meterLevel() {
      let v;
      if (this.isSpotify && !cable.on) v = media.playing ? clamp(A.energy * 1.3) * this.fader : 0;
      else { this.n.meter.getFloatTimeDomainData(this.td); let m = 0; for (let i = 0; i < 256; i++) { const a = Math.abs(this.td[i]); if (a > m) m = a; } v = clamp(m * 1.1); }
      this.level = Math.max(v, this.level * .9); return this.level;
    }
  }
  const dA = new Deck('A', 'spotify'), dB = new Deck('B', 'none'), decks = { A: dA, B: dB };
  const other = d => d === dA ? dB : dA;

  /* ---------- Spotify through a virtual cable (only if the user has one installed) ---------- */
  const cable = { id: null, on: false, node: null, stream: null, trim: ac.createGain(), an: ac.createAnalyser(), peak: .05, td: new Float32Array(1024) };
  cable.an.fftSize = 1024; cable.trim.gain.value = 12; cable.trim.connect(dA.n.in);
  // Spotify can arrive through the cable very quietly, so its level is brought up to match the other deck.
  function cableLevel() {
    if (!cable.on || !media.playing) return; cable.an.getFloatTimeDomainData(cable.td); let m = 0; for (let i = 0; i < 1024; i++) { const a = Math.abs(cable.td[i]); if (a > m) m = a; }
    cable.peak = Math.max(cable.peak * .9995, m, .005); ramp(cable.trim.gain, clamp(.6 / cable.peak, 1, 60), .4);
  }
  async function findCable() {
    try { const devs = await navigator.mediaDevices.enumerateDevices(); const c = devs.find(x => x.kind === 'audioinput' && /cable output/i.test(x.label)); cable.id = c ? c.deviceId : null; } catch { cable.id = null; }
    return cable.id;
  }
  // on: Spotify's sound is moved into the cable and played by the mixer. off: Spotify goes back to the normal Windows output.
  // remember = false keeps the user's choice, for when deck A only borrows the deck for a song file.
  async function setCable(on, remember = true) {
    if (!on) { player.control('route default'); if (cable.node) cable.node.disconnect(); if (cable.stream) cable.stream.getTracks().forEach(t => t.stop()); cable.node = cable.stream = null; cable.on = false; if (remember) store.set('cable', '0'); gains(); return; }
    if (!await findCable()) return false;
    try {
      cable.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: cable.id }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } });
      cable.node = ac.createMediaStreamSource(cable.stream); cable.node.connect(cable.an); cable.node.connect(cable.trim); cable.on = true; if (ac.state !== 'running') ac.resume();
      player.control('route cable'); store.set('cable', '1'); gains(); return true;
    } catch { cable.on = false; player.control('route default'); return false; }
  }

  /* ---------- volumes ---------- */
  function gains() {
    const ga = xf <= .5 ? 1 : (1 - xf) * 2, gb = xf >= .5 ? 1 : xf * 2;
    ramp(dA.n.xf.gain, ga); ramp(dB.n.xf.gain, gb); ramp(dA.n.fader.gain, dA.isSpotify && !cable.on ? 1 : dA.fader * dA.fader); ramp(dB.n.fader.gain, dB.fader * dB.fader);
    dj.xf = xf;
    if (dA.isSpotify && !cable.on && dj.known && !volLinked) { volLinked = true; dA.fader = dj.vol; E.A.fader.value = dj.vol; }   // first, take the fader from Spotify's own volume
    if (dA.isSpotify && !cable.on && dj.known) { dj.vol = dA.fader; sendVol(); }   // only once Spotify's own volume is known, so it never jumps      // Spotify plays straight to the speakers, so its Windows volume is the fader
  }
  function setXf(v) { xf = clamp(v); gains(); E.xf.value = xf; }

  /* ---------- sync and auto mix ---------- */
  function sync(d) {
    const o = other(d), target = o.liveBpm;
    if (d.kind !== 'file') return tip(d.isSpotify ? 'Spotify can\u2019t change speed. Press SYNC on the other deck to match it to Spotify.' : `Load a song on deck ${d.id} first.`, true);
    if (!d.bpm || !target) return tip(`Nothing to match yet: start a song on deck ${o.id} first.`, true);
    let r = target / d.bpm; while (r > 1.42) r /= 2; while (r < .71) r *= 2;
    d.setRate(r); d.synced = true; E[d.id].tempo.value = clamp((r - 1) * 100, -16, 16);
    if (d.playing && o.isPlaying) {
      const op = o.kind === 'file' ? frac((o.pos() - o.first) / o.bd) : A.beat, dp = frac((d.pos() - d.first) / d.bd); let df = op - dp; if (df > .5) df -= 1; if (df < -.5) df += 1;
      d.seek(d.pos() + df * d.bd);
    }
    tip(`Deck ${d.id} now plays at ${Math.round(d.liveBpm)} BPM, the same speed as deck ${o.id}.`, true);
  }
  function autoMix() {
    if (xfAnim) { xfAnim = null; return; }
    const from = xf <= .5 ? dA : dB, to = other(from), end = to === dB ? 1 : 0;
    if (to.kind === 'none') return tip(`Load a song on deck ${to.id} first, then Auto mix will blend into it.`, true);
    if (to.kind === 'file' && from.isPlaying && !to.playing) sync(to);
    to.play();
    xfAnim = { t0: performance.now(), a: xf === .5 ? (end ? 0 : 1) : xf, b: end, ms: 9000, from };
    tip(`Auto mix: blending from deck ${from.id} to deck ${to.id} over 9 seconds.`, true);
  }

  /* ---------- recording the mix ---------- */
  let rec = null;
  function toggleRec() {
    if (rec) { rec.stop(); return; }
    const chunks = []; rec = new MediaRecorder(recOut.stream, { mimeType: 'audio/webm;codecs=opus' });
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => { rec = null; E.rec.classList.remove('on'); E.rec.textContent = 'REC'; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks, { type: 'audio/webm' })); a.download = `Pulse mix ${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.webm`; a.click(); };
    rec.start(1000); E.rec.classList.add('on'); E.rec.textContent = 'STOP';
  }

  /* ---------- the screen ---------- */
  const root = $('mixer'), E = { A: {}, B: {} };
  const deckHTML = id => `
  <section class="deck" id="deck${id}">
    <header><b class="tag">${id}</b><div class="meta"><div class="t" data-k="title"></div><div class="s" data-k="sub"></div></div>
      <div class="bpm" data-tip="BPM is the song\u2019s speed in beats per minute. Two songs blend smoothly when their BPM match, which is what SYNC does."><span data-k="bpm">--</span><small>BPM</small></div></header>
    <canvas class="wave" data-k="wave" width="940" height="100" data-tip="Top: the song scrolling past the white line, with a mark on every beat (bright marks start a bar). Line up the beat marks of both decks to blend. Bottom strip: the whole song; click it to jump."></canvas>
    <div class="body">
      <div class="jogcol">
        <canvas class="jog" data-k="jog" width="340" height="340" data-tip="The platter. Drag it round to scrub forward or back through the song."></canvas>
        <div class="dots" data-k="dots" data-tip="These four lights count the beats of the bar."><i></i><i></i><i></i><i></i></div>
      </div>
      <div class="ctl">
        <div class="row big">
          <button data-k="cue" data-tip="CUE: while paused, marks this spot as the song\u2019s start point. While playing, jumps back to it and stops.">CUE</button>
          <button data-k="play" class="play" data-tip="Play or pause this deck.">PLAY</button>
          <button data-k="sync" data-tip="SYNC: speeds this song up or slows it down so its beat matches the other deck. Press it before you blend.">SYNC</button>
        </div>
        <div class="row"><label>SPEED</label><input type="range" data-k="tempo" min="-16" max="16" step="0.1" value="0" data-tip="Speed: slide to play faster or slower (this also raises or lowers the pitch, like a real record). Double-click to reset."><output data-k="tempoV">0.0%</output></div>
        <div class="row"><label>HOT CUES</label><div class="pads" data-k="cues" data-tip="Hot cues: press an empty pad to save this spot, press it again any time to jump straight back. Right-click a pad to clear it."><button>1</button><button>2</button><button>3</button><button>4</button></div></div>
        <div class="row"><label>LOOP</label><div class="pads loops" data-k="loops" data-tip="Loop: repeats this many beats over and over. Press the lit button again to carry on with the song."><button data-n="0.5">\u00bd</button><button data-n="1">1</button><button data-n="2">2</button><button data-n="4">4</button><button data-n="8">8</button></div></div>
        <div class="row"><label>JUMP</label><div class="pads" data-tip="Jump 4 beats back or forward without losing the beat."><button data-k="back">\u25c0 4</button><button data-k="fwd">4 \u25b6</button></div><button data-k="key" data-tip="Key lock: keeps the song\u2019s pitch the same when you change its speed, so voices don\u2019t sound squeaky or deep.">KEY LOCK</button><button data-k="brake" data-tip="Brake: slows the song to a stop like a record player being switched off.">BRAKE</button></div>
        <div class="row"><label>EFFECTS</label><div class="pads"><button data-k="echo" data-tip="Echo: repeats the sound in time with the beat. Great on the last word before you switch songs.">ECHO</button><button data-k="rev" data-tip="Reverb: makes the song sound like it is in a huge hall.">REVERB</button><button data-k="fl" data-tip="Flanger: a slow, sweeping jet-plane whoosh.">FLANGER</button></div><div class="kn-host sm" data-k="fxk"></div></div>
        <div class="row src" data-k="srcrow"></div>
      </div>
    </div>
    <div class="na-note" data-k="note"></div>
  </section>`;
  const chHTML = id => `<div class="ch" id="ch${id}"><b>${id}</b><div class="kn-host" data-k="high"></div><div class="kn-host" data-k="mid"></div><div class="kn-host" data-k="low"></div><div class="kn-host" data-k="filter"></div>
    <input type="range" class="vert" data-k="fader" min="0" max="1" step="0.005" value="1" data-tip="Volume of deck ${id}."></div>`;
  root.innerHTML = `<div class="mxin">${deckHTML('A')}
    <section class="center"><h3>MIXER</h3><div class="chs">${chHTML('A')}
      <div class="mid"><div class="kn-host" id="masterk"></div><div class="meters" data-tip="Loudness of each deck. If the top lights stay red, turn that deck down."><div class="m" id="mA"><i></i></div><div class="m" id="mB"><i></i></div></div></div>${chHTML('B')}</div>
      <div class="xfrow"><span>A</span><input type="range" id="xf" min="0" max="1" step="0.005" value="0.5" data-tip="Crossfader: slide left to hear only deck A, right for only deck B, middle for both. This is how you switch between songs. Double-click for the middle."><span>B</span></div>
      <div class="row big"><button id="automix" data-tip="Auto mix: matches the speed of the other deck, starts it and slides the crossfader across for you.">AUTO MIX</button><button id="rec" data-tip="Records your mix to a file. It records songs from Your music; Spotify is only recorded when it runs through the mixer.">REC</button></div>
    </section>${deckHTML('B')}
    <section class="lib"><div class="libmain"><div class="libhead"><b>YOUR MUSIC</b><input type="text" id="libq" placeholder="Search" aria-label="Search your music"><button id="addfolder" data-tip="Add every song in a folder on this PC.">Add folder</button><button id="addfiles" data-tip="Add single song files.">Add files</button><span id="libcount"></span></div><div id="liblist"></div></div><div class="sampler"><b>SAMPLER</b><div class="spads" id="spads"></div></div></section>
    <div id="guide" aria-live="polite"><b>TIP</b><span id="guidetext"></span></div></div>`;
  for (const id of ['A', 'B']) {
    root.querySelectorAll(`#deck${id} [data-k], #ch${id} [data-k]`).forEach(el => { E[id][el.dataset.k] = el; });
    E[id].root = $('deck' + id); E[id].meter = $('m' + id).firstElementChild;
  }
  E.xf = $('xf'); E.rec = $('rec'); E.auto = $('automix'); E.guide = $('guidetext');

  // a round knob: drag up or down, scroll, or double-click to reset
  function makeKnob(host, o) {
    host.innerHTML = `<div class="kn" tabindex="0" role="slider" aria-label="${o.label}" aria-valuemin="0" aria-valuemax="100"><i></i></div><span>${o.label}</span>`;
    host.dataset.tip = o.tip; const k = host.firstElementChild; let v = o.def, y0 = 0, v0 = 0, drag = false;
    const paint = () => { k.style.setProperty('--a', (-135 + v * 270) + 'deg'); k.setAttribute('aria-valuenow', Math.round(v * 100)); k.classList.toggle('moved', Math.abs(v - o.def) > .001); };
    const setV = x => { v = clamp(x); if (Math.abs(v - o.def) < .03) v = o.def; paint(); o.set(v); };
    k.addEventListener('pointerdown', e => { drag = true; y0 = e.clientY; v0 = v; try { k.setPointerCapture(e.pointerId); } catch { } });
    k.addEventListener('pointermove', e => { if (drag) setV(v0 - (e.clientY - y0) / 130); });
    k.addEventListener('pointerup', () => { drag = false; }); k.addEventListener('pointercancel', () => { drag = false; });
    k.addEventListener('dblclick', () => setV(o.def));
    k.addEventListener('wheel', e => { e.preventDefault(); setV(v - Math.sign(e.deltaY) * .05); }, { passive: false });
    k.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setV(v + .05); else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setV(v - .05); });
    paint();
  }
  for (const id of ['A', 'B']) {
    const d = decks[id], e = E[id];
    makeKnob(e.high, { label: 'HIGH', def: .5, tip: 'High: the crisp top of the song (cymbals, hi-hats). Turn left to remove it, double-click to reset.', set: v => { d.eq[0] = v; d.applyEq(); } });
    makeKnob(e.mid, { label: 'MID', def: .5, tip: 'Mid: the middle of the song (voices, melodies). Turn left to remove it, double-click to reset.', set: v => { d.eq[1] = v; d.applyEq(); } });
    makeKnob(e.low, { label: 'LOW', def: .5, tip: 'Low: the bass and kick drum. When you blend two songs, turn LOW down on one so the basses don\u2019t clash.', set: v => { d.eq[2] = v; d.applyEq(); } });
    makeKnob(e.filter, { label: 'FILTER', def: .5, tip: 'Filter: turn left for a muffled, underwater sound; turn right for a thin, radio sound. Middle is off. A slow turn makes a classic build-up.', set: v => { d.filterV = v; d.applyFilter(); } });
    makeKnob(e.fxk, { label: 'AMOUNT', def: .5, tip: 'How strong the echo and reverb are.', set: v => { d.fxAmt = v; d.applyFx(); } });
    e.fader.oninput = () => { d.fader = +e.fader.value; gains(); };
    e.play.onclick = () => { if (d.kind === 'none') return tip(`Deck ${id} is empty. Pick a song in Your music below and press ${id}.`, true); d.toggle(); };
    e.cue.onclick = () => {
      if (d.kind === 'none') return;
      if (d.isPlaying) { d.seek(d.cue); d.pause(); } else { d.cue = d.quant(d.pos()); tip(`Start point of deck ${id} set at ${fmt(d.cue)}.`, true); }
    };
    e.sync.onclick = () => sync(d);
    e.tempo.oninput = () => { d.setRate(1 + e.tempo.value / 100); d.synced = false; };
    e.tempo.ondblclick = () => { e.tempo.value = 0; d.setRate(1); d.synced = false; };
    [...e.cues.children].forEach((b, i) => {
      b.onclick = () => { if (d.kind === 'none') return; if (d.cues[i] == null) d.cues[i] = d.isPlaying ? d.quant(d.pos()) : d.pos(); else d.seek(d.cues[i]); };
      b.oncontextmenu = ev => { ev.preventDefault(); d.cues[i] = null; };
    });
    [...e.loops.children].forEach(b => { b.onclick = () => d.setLoop(+b.dataset.n); });
    e.back.onclick = () => d.jump(-4); e.fwd.onclick = () => d.jump(4);
    e.echo.onclick = () => { d.echoOn = !d.echoOn; d.fxTime(); d.applyFx(); }; e.rev.onclick = () => { d.revOn = !d.revOn; d.applyFx(); }; e.fl.onclick = () => { d.flOn = !d.flOn; d.applyFx(); };
    e.key.onclick = () => { if (d.kind !== 'file') return tip('Key lock needs a song from Your music on this deck.', true); d.setKeylock(!d.keylock); }; e.brake.onclick = () => d.brake();
    e.wave.addEventListener('pointerdown', ev => { if (!d.dur) return; const r = e.wave.getBoundingClientRect(); if ((ev.clientY - r.top) / r.height > .72) d.seek((ev.clientX - r.left) / r.width * d.dur); });
    // the platter
    let j = null;
    const ang = ev => { const r = e.jog.getBoundingClientRect(); return Math.atan2(ev.clientY - r.top - r.height / 2, ev.clientX - r.left - r.width / 2); };
    e.jog.addEventListener('pointerdown', ev => { if (!d.dur) return; try { e.jog.setPointerCapture(ev.pointerId); } catch { } j = { a: ang(ev), was: d.isPlaying, p: d.pos(), at: 0, moved: 0 }; if (d.kind === 'file') d.pause(); d.scrub = true; });
    e.jog.addEventListener('pointermove', ev => {
      if (!j) return; const a = ang(ev); let df = a - j.a; if (df > Math.PI) df -= TAU; if (df < -Math.PI) df += TAU; j.a = a; j.moved += Math.abs(df);
      j.p = clamp(j.p + df / TAU * (d.isSpotify ? 5 : 1.8), 0, d.dur - .1); d.scrubPos = j.p;
      const now = performance.now(); if (d.kind === 'file' && now - j.at > 70) { j.at = now; d.grain(j.p); }
    });
    const up = () => { if (!j) return; const o = j; j = null; d.scrub = false; if (d.isSpotify) { if (o.moved > .06) d.seek(o.p); } else { d.offset = o.p; if (o.was) d.play(); } };
    e.jog.addEventListener('pointerup', up); e.jog.addEventListener('pointercancel', up);
  }
  makeKnob($('masterk'), { label: 'MASTER', def: .8, tip: 'Master: the overall volume of the songs playing from Your music.', set: v => ramp(master.gain, v * v * 1.5625) });
  master.gain.value = 1;
  E.xf.oninput = () => { xfAnim = null; xf = +E.xf.value; gains(); }; E.xf.ondblclick = () => { xfAnim = null; setXf(.5); };
  E.auto.onclick = autoMix; E.rec.onclick = toggleRec;
  for (const [name, what, play] of SAMPLES) { const b = document.createElement('button'); b.textContent = name; b.dataset.tip = `Sampler: ${what} It plays over whatever is on the decks.`; b.onclick = () => { if (ac.state !== 'running') ac.resume(); play(); }; $('spads').append(b); }

  /* ---------- tips for beginners ---------- */
  let tipText = '', tipUntil = 0, hoverTip = '';
  function tip(t, hold) { tipText = t; tipUntil = performance.now() + (hold ? 6000 : 0); }
  root.addEventListener('mouseover', e => { const el = e.target.closest('[data-tip]'); hoverTip = el ? el.dataset.tip : ''; });
  root.addEventListener('mouseleave', () => { hoverTip = ''; });
  function nextStep() {
    const aOn = dA.isPlaying, bOn = dB.isPlaying;
    if (!aOn && !bOn && dB.kind === 'none') return lib.length ? 'Start here: play a song in Spotify (deck A), or pick a song below and press A or B to put it on a deck. Hover over anything to see what it does.' : 'Start here: press Add folder and choose where your music files are. Spotify keeps playing on deck A in the meantime.';
    if (dB.kind === 'none') return lib.length ? 'Next: pick a song from Your music below and press B to load it onto the right deck.' : 'Next: press Add folder to bring in your own music files, then load one onto deck B.';
    if (aOn && !bOn) return xf > .85 ? 'Deck A is playing but the crossfader is on B, so you can\u2019t hear it. Slide it back, or press PLAY on deck B.' : 'Next: press SYNC on deck B so both songs run at the same speed, then press PLAY on deck B.';
    if (bOn && !aOn) return 'Deck B is playing. Load or start the next song on deck A, then blend back with the crossfader or AUTO MIX.';
    if (aOn && bOn) return Math.abs(xf - .5) < .35 ? 'Both songs are playing. Slide the crossfader toward the new song, and turn LOW down on the old one as it leaves. Or press AUTO MIX.' : 'Nice mix. Stop the song you can\u2019t hear and load the next one on that deck.';
    return 'Press PLAY on a deck to start.';
  }

  /* ---------- your music ---------- */
  let lib = [], libQ = '';
  const bpmCache = (() => { try { return JSON.parse(store.get('bpms', '{}')); } catch { return {}; } })();
  const nameOf = p => p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  function drawLib() {
    const box = $('liblist'); box.textContent = '';
    const q = libQ.trim().toLowerCase(), rows = lib.filter(p => !q || nameOf(p).toLowerCase().includes(q)).slice(0, 300);
    $('libcount').textContent = lib.length ? `${lib.length} song${lib.length === 1 ? '' : 's'}` : '';
    if (!lib.length) { const m = document.createElement('p'); m.className = 'empty'; m.textContent = 'No songs here yet. Press Add folder and choose the folder with your music files (MP3, WAV, FLAC, M4A). Spotify songs can\u2019t be loaded onto a deck: Spotify only allows that in rekordbox, Serato and djay. Spotify still plays live on deck A.'; box.append(m); return; }
    for (const p of rows) {
      const r = document.createElement('div'); r.className = 'song';
      const n = document.createElement('span'); n.className = 'n'; n.textContent = nameOf(p);
      const b = document.createElement('span'); b.className = 'b'; b.textContent = bpmCache[p] ? `${Math.round(bpmCache[p])} BPM` : '';
      r.append(n, b);
      for (const id of ['A', 'B']) { const bt = document.createElement('button'); bt.textContent = id; bt.dataset.tip = `Load this song onto deck ${id}.`; bt.onclick = () => load(id, p); r.append(bt); }
      r.ondblclick = e => { if (e.target.tagName !== 'BUTTON') load(dB.isPlaying && !dA.isPlaying ? 'A' : 'B', p); };
      box.append(r);
    }
  }
  $('libq').oninput = e => { libQ = e.target.value; drawLib(); };
  $('addfolder').onclick = async () => { lib = await player.lib.add('folder'); drawLib(); };
  $('addfiles').onclick = async () => { lib = await player.lib.add('files'); drawLib(); };
  player.lib.list().then(l => { lib = l || []; drawLib(); });

  async function load(id, p) {
    const d = decks[id];
    if (d.kind === 'file' && d.playing) return tip(`Deck ${id} is playing. Pause it first, then load the new song.`, true);
    tip(`Loading \u201c${nameOf(p)}\u201d onto deck ${id}\u2026`, true);
    try {
      const u8 = await player.lib.read(p); if (!u8) throw new Error('missing');
      const buf = await ac.decodeAudioData(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
      if (id === 'A' && d.isSpotify) { if (media.playing) player.control('toggle'); if (cable.on) await setCable(false, false); }
      d.reset(); d.kind = 'file'; d.buffer = buf; d.title = nameOf(p); d.peaks = peaksOf(buf); d.detail = detailOf(buf);
      const an = analyze(buf); d.bpm = an.bpm; d.first = an.first; d.cue = an.first;
      if (an.bpm) { bpmCache[p] = an.bpm; store.set('bpms', JSON.stringify(bpmCache)); }
      E[id].tempo.value = 0; d.fxTime(); drawWave(d); drawLib(); refreshSrc(); gains();
      tip(`\u201c${d.title}\u201d is on deck ${id}${an.bpm ? ` (${Math.round(an.bpm)} BPM)` : ''}. Press PLAY, or SYNC first to match the other deck.`, true);
    } catch (e) { tip(`That file couldn\u2019t be opened. It may be moved, protected or in a format this app can\u2019t read.`, true); }
  }
  function eject(id) {
    const d = decks[id]; d.reset(); d.kind = id === 'A' ? 'spotify' : 'none'; E[id].tempo.value = 0; refreshSrc(); gains();
    if (id === 'A' && cable.id && store.get('cable', '1') === '1') setCable(true).then(refreshSrc);
  }
  function refreshSrc() {
    for (const id of ['A', 'B']) {
      const d = decks[id], row = E[id].srcrow; row.textContent = '';
      const add = (txt, tipT, fn) => { const b = document.createElement('button'); b.textContent = txt; b.dataset.tip = tipT; b.onclick = fn; row.append(b); return b; };
      if (d.kind === 'file') add(id === 'A' ? 'Back to Spotify' : 'Unload', id === 'A' ? 'Take this song off deck A and put Spotify back on it.' : 'Take this song off the deck.', () => eject(id));
      if (d.isSpotify) {
        add('\u25c0\u25c0', 'Previous Spotify song.', () => player.control('prev')); add('\u25b6\u25b6', 'Next Spotify song.', () => player.control('next'));
        add(cable.on ? 'Spotify: through mixer' : 'Mix Spotify for real', cable.on ? 'Spotify is running through the mixer. Press to send it straight to your speakers again (EQ, filter and effects then stop working on it).' : 'Runs Spotify\u2019s sound through the mixer so EQ, filter and effects work on it.', async () => {
          if (cable.on) { await setCable(false); refreshSrc(); return; }
          const ok = await setCable(true); refreshSrc();
          tip(ok ? 'Spotify now runs through the mixer, so EQ, filter and effects work on it. It goes back to your normal sound output when you switch this off or close the app.' : 'To mix Spotify for real, the free VB-CABLE virtual audio cable has to be installed. Then press this again.', true);
          tipUntil = performance.now() + 20000;
        });
      }
      E[id].root.classList.toggle('nomix', !d.mixable); $('ch' + id).classList.toggle('nomix', !d.mixable); E[id].root.classList.toggle('nofile', d.kind !== 'file');
      E[id].note.textContent = d.isSpotify && !cable.on ? 'Spotify deck: play, jump, hot cues, volume and crossfader work. Speed, loops, EQ, filter and effects need a song from Your music.' : d.kind === 'none' ? 'Empty deck. Load a song from Your music below.' : '';
    }
  }

  /* ---------- drawing ---------- */
  function drawWave(d) {
    const mk = col => { const cv = document.createElement('canvas'); cv.width = 940; cv.height = 24; const c = cv.getContext('2d'); c.fillStyle = col; const n = d.peaks.length; for (let i = 0; i < n; i++) { const h = Math.max(1, d.peaks[i] * 11), x = i / n * 940; c.fillRect(x, 12 - h, 940 / n * .8, h * 2); } return cv; };
    d.wave = d.peaks ? { dim: mk('rgba(255,255,255,.3)'), lit: mk('#fff') } : null;
  }
  const CUE_COL = ['#ff5a5a', '#ffd24a', '#4ad6ff', '#8cff6a'];
  // Top 70 rows: the song scrolling past a fixed line, with beat marks. Bottom 24 rows: the whole song.
  function paintWave(d, cv) {
    const c = cv.getContext('2d'), w = cv.width, dur = d.dur, pos = dur ? clamp(d.scrub ? d.scrubPos : d.pos(), 0, dur) : 0, p = dur ? pos / dur : 0, ZH = 70, OY = 76, OH = 24, col = T.c[d.id === 'A' ? 0 : 1];
    c.clearRect(0, 0, w, cv.height); c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 0, w, ZH); c.fillRect(0, OY, w, OH);
    if (d.detail) {
      const R = 150, span = 8, x0 = pos - span / 2, pps = w / span, mid = ZH / 2, bw = pps / R + .4;
      if (d.loop) { c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect((d.loop.start - x0) * pps, 0, (d.loop.end - d.loop.start) * pps, ZH); }
      if (d.bpm) for (let k = Math.ceil((x0 - d.first) / d.bd); ; k++) { const t = d.first + k * d.bd; if (t > x0 + span) break; if (t < 0 || t > dur) continue; const bar = ((k % 4) + 4) % 4 === 0; c.fillStyle = bar ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.2)'; c.fillRect((t - x0) * pps - (bar ? 1 : .5), 0, bar ? 2 : 1, ZH); }
      const i0 = Math.max(0, Math.floor(x0 * R)), i1 = Math.min(d.detail.length, Math.ceil((x0 + span) * R)), ip = Math.min(i1, Math.max(i0, Math.floor(pos * R)));
      c.fillStyle = 'rgba(255,255,255,.4)'; for (let i = i0; i < ip; i++) { const hh = Math.max(1, d.detail[i] * (mid - 3)); c.fillRect((i / R - x0) * pps, mid - hh, bw, hh * 2); }
      c.fillStyle = rgb(col); for (let i = ip; i < i1; i++) { const hh = Math.max(1, d.detail[i] * (mid - 3)); c.fillRect((i / R - x0) * pps, mid - hh, bw, hh * 2); }
      d.cues.forEach((q, i) => { if (q == null || q < x0 || q > x0 + span) return; const x = (q - x0) * pps; c.fillStyle = CUE_COL[i]; c.fillRect(x - 1.5, 0, 3, ZH); c.font = '700 18px "Segoe UI"'; c.textAlign = 'left'; c.fillText(i + 1, x + 5, 18); });
      c.fillStyle = '#fff'; c.fillRect(w / 2 - 1.5, 0, 3, ZH);
    } else if (d.isSpotify) {
      c.strokeStyle = rgb(col); c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 256; i++) { const x = i / 255 * w, y = ZH / 2 + (media.playing ? A.Wv[i] : 0) * (ZH / 2 - 6); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
      c.fillStyle = 'rgba(255,255,255,.5)'; c.font = '600 18px "Segoe UI"'; c.textAlign = 'right'; c.fillText('SPOTIFY \u00b7 LIVE', w - 12, 22);
    } else { c.fillStyle = 'rgba(255,255,255,.35)'; c.font = '600 22px "Segoe UI"'; c.textAlign = 'center'; c.fillText('EMPTY', w / 2, 44); }
    if (d.wave) {
      c.drawImage(d.wave.dim, 0, OY); c.save(); c.beginPath(); c.rect(0, OY, w * p, OH); c.clip(); c.drawImage(d.wave.lit, 0, OY); c.globalCompositeOperation = 'source-atop'; c.fillStyle = rgb(col, .85); c.fillRect(0, OY, w * p, OH); c.restore();
      if (d.loop) { c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(d.loop.start / dur * w, OY, Math.max(3, (d.loop.end - d.loop.start) / dur * w), OH); }
    } else if (d.isSpotify) { c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(0, OY + 8, w, 8); c.fillStyle = rgb(col); c.fillRect(0, OY + 8, w * p, 8); }
    if (dur) {
      d.cues.forEach((q, i) => { if (q == null) return; c.fillStyle = CUE_COL[i]; c.fillRect(q / dur * w - 1.5, OY, 3, OH); });
      if (d.kind === 'file') { c.fillStyle = 'rgba(255,255,255,.7)'; const x = d.cue / dur * w; c.beginPath(); c.moveTo(x - 6, OY + OH); c.lineTo(x + 6, OY + OH); c.lineTo(x, OY + OH - 10); c.fill(); }
      c.fillStyle = '#fff'; c.fillRect(w * p - 1.5, OY, 3, OH);
    }
  }
  const artB = { art: TR[1].art, c: T.c }, artA = { art: TR[2 % TR.length].art, c: T.c };
  function paintJog(d, cv) {
    const c = cv.getContext('2d'), s = cv.width, r = s / 2 - 22, p = d.scrub ? d.scrubPos : d.pos(), rot = (p || 0) * TAU * .555;
    c.clearRect(0, 0, s, s);
    const ring = c.createRadialGradient(s / 2, s / 2, r, s / 2, s / 2, r + 22); ring.addColorStop(0, '#2c2c32'); ring.addColorStop(1, '#101013'); c.fillStyle = ring; c.beginPath(); c.arc(s / 2, s / 2, r + 21, 0, TAU); c.fill();
    const on = d.isPlaying, col = T.c[d.id === 'A' ? 0 : 1]; c.lineWidth = 5;
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU - Math.PI / 2, v = on ? fs(A, Math.abs(i / 40 * 2 - 1)) * (d.isSpotify || d.kind === 'file' ? 1 : 0) : 0; c.strokeStyle = rgb(col, d.kind === 'none' ? .08 : .14 + v * .86); c.beginPath(); c.arc(s / 2, s / 2, r + 13, a + .02, a + TAU / 40 - .02); c.stroke(); }
    const Tx = d.isSpotify ? T : d.id === 'A' ? artA : artB; if (!d.isSpotify) Tx.c = T.c;
    c.globalAlpha = d.kind === 'none' ? .35 : 1; vinyl(c, s / 2, s / 2, r, rot, Tx, r * .36, -.7); c.globalAlpha = 1;
    const a = rot - Math.PI / 2; c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(s / 2 + Math.cos(a) * r * .8, s / 2 + Math.sin(a) * r * .8); c.lineTo(s / 2 + Math.cos(a) * r * .97, s / 2 + Math.sin(a) * r * .97); c.stroke(); c.lineCap = 'butt';
  }
  function backdrop(w, h) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const g0 = ctx.createLinearGradient(0, 0, 0, h); g0.addColorStop(0, '#0b0a0e'); g0.addColorStop(1, '#060508'); ctx.fillStyle = g0; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter'; const k = mode === 'immersion' ? 1.5 : 1;
    for (let i = 0; i < 6; i++) {
      const x0 = w * (.08 + i * .168), a = Math.PI / 2 + Math.sin(A.t * .6 + i * 1.3) * .5 + (i % 2 ? 1 : -1) * A.kick * .18, len = h * 1.25, hw = w * (.02 + A.bass * .025);
      const x1 = x0 + Math.cos(a) * len, y1 = -20 + Math.sin(a) * len, g = ctx.createLinearGradient(x0, -20, x1, y1), col = pal(T, i / 5);
      g.addColorStop(0, rgb(col, (.05 + A.energy * .1 + A.kick * .07) * k)); g.addColorStop(1, rgb(col, 0)); ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x0 - 5, -20); ctx.lineTo(x0 + 5, -20); ctx.lineTo(x1 + Math.sin(a) * hw, y1 - Math.cos(a) * hw); ctx.lineTo(x1 - Math.sin(a) * hw, y1 + Math.cos(a) * hw); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  let slow = 0, shown = '';
  function frame(now) {
    backdrop(c2.width, c2.height);
    if (xfAnim) {
      const t = clamp((now - xfAnim.t0) / xfAnim.ms), e = t * t * (3 - 2 * t); setXf(xfAnim.a + (xfAnim.b - xfAnim.a) * e);
      if (t >= 1) { const f = xfAnim.from; xfAnim = null; f.pause(); tip(`Mix done. Deck ${f.id} has stopped, so you can load the next song on it.`, true); }
    }
    for (const id of ['A', 'B']) { const d = decks[id], e = E[id]; paintWave(d, e.wave); paintJog(d, e.jog); e.meter.style.height = (d.meterLevel() * (id === 'A' && d.isSpotify && !cable.on ? (xf <= .5 ? 1 : (1 - xf) * 2) : 1) * 100).toFixed(0) + '%'; }
    if (now - slow < 90) return; slow = now; cableLevel();
    for (const id of ['A', 'B']) {
      const d = decks[id], e = E[id], p = d.pos(), on = d.isPlaying;
      const title = d.isSpotify ? T.title : d.kind === 'file' ? d.title : 'Empty deck', sub = d.isSpotify ? `${T.artist || 'Spotify'}  \u00b7  ${fmt(p)} / ${fmt(d.dur)}` : d.kind === 'file' ? `${fmt(p)} / ${fmt(d.dur)}  \u00b7  \u2212${fmt(Math.max(0, d.dur - p))}` : 'Load a song from Your music';
      if (e.title.textContent !== title) e.title.textContent = title; e.sub.textContent = sub;
      const bpm = d.liveBpm; e.bpm.textContent = bpm ? (d.kind === 'file' ? bpm.toFixed(1) : Math.round(bpm)) : '--';
      e.play.textContent = on ? 'PAUSE' : 'PLAY'; e.play.classList.toggle('on', on); e.sync.classList.toggle('on', d.synced);
      e.tempoV.textContent = `${d.rate >= 1 ? '+' : ''}${((d.rate - 1) * 100).toFixed(1)}%`;
      [...e.cues.children].forEach((b, i) => { b.style.setProperty('--pc', d.cues[i] == null ? 'transparent' : CUE_COL[i]); b.classList.toggle('set', d.cues[i] != null); });
      [...e.loops.children].forEach(b => b.classList.toggle('on', !!d.loop && d.loop.n === +b.dataset.n));
      e.echo.classList.toggle('on', d.echoOn); e.rev.classList.toggle('on', d.revOn); e.fl.classList.toggle('on', d.flOn); e.key.classList.toggle('on', d.keylock);
      const beat = !on ? -1 : d.kind === 'file' && d.bpm ? ((Math.floor((p - d.first) / d.bd) % 4) + 4) % 4 : A.beatN % 4;
      [...e.dots.children].forEach((el, i) => el.classList.toggle('on', i === beat));
      if (id === 'A' && d.isSpotify && !cable.on && dj.known && document.activeElement !== e.fader && Math.abs(+e.fader.value - dj.vol) > .01) { e.fader.value = dj.vol; d.fader = dj.vol; volLinked = true; }
    }
    E.auto.classList.toggle('on', !!xfAnim);
    const t = hoverTip || (now < tipUntil ? tipText : nextStep());
    if (t !== shown) { shown = t; E.guide.textContent = t; }
  }
  function layout() {
    const s = Math.min(innerWidth / 1280, (innerHeight - 52) / 668); root.style.transform = `scale(${s})`; root.style.left = Math.max(0, (innerWidth - 1280 * s) / 2) + 'px';
  }
  addEventListener('resize', layout); layout(); refreshSrc();
  // If the virtual cable is installed, run Spotify through the mixer from the start (unless it was switched off).
  findCable().then(id => { if (Q.get('nocable') === '1') return;      // self-tests leave Spotify's output alone
    if (id && store.get('cable', '1') === '1' && dA.isSpotify) setCable(true).then(refreshSrc); else if (id) player.control('route default'); });
  return { frame, load, decks, analyze, state: () => ({ xf, lib: lib.length, cable: !!cable.id, cableOn: cable.on, A: { kind: dA.kind, playing: dA.isPlaying, bpm: dA.bpm, rate: dA.rate, pos: dA.pos(), level: dA.level }, B: { kind: dB.kind, playing: dB.isPlaying, bpm: dB.bpm, rate: dB.rate, pos: dB.pos(), level: dB.level, loop: dB.loop, first: dB.first } }) };
})();
