// Hub soundtrack: "Dawn of the Hollow" — a transformed, re-orchestrated
// arrangement of the "Dawn of the Doors" tune the owner attached.
//
// The attached recording is NOT shipped, sampled or embedded. Its harmony
// and lead line were transcribed from the m4a (64 bars of 4/4 at ~72 BPM:
// B - D - G - A, two 4-bar melody themes), then re-imagined from scratch:
//   * transposed down a whole tone (A - C - F - G) and played at 76 BPM;
//   * rebuilt with new Web Audio voices (warm analog-style pad, sub bass,
//     glass/celesta bell, felt piano, music-box arpeggio, soft heartbeat
//     pulse + shaker, slow wind swells, convolution room);
//   * re-structured with an original intro, answer theme, 8-bar bridge,
//     countermelody, dynamics arc and outro (~3:10, seamless loop).
// Everything is synthesised live with Web Audio; there are no audio files.

const BPM = 76, BEAT = 60 / BPM, BAR = 4 * BEAT;

// ---------- score ----------
// Chord voicings in the new key (A major / modal): pad = mid-register
// voicing with smooth voice leading, bass = root, fifth = soft pickup,
// arp = 8-note music-box pattern (played an octave up/down in places).
const CHORDS = {
  A: { pad: [57, 61, 64, 69], bass: 45, fifth: 52, arp: [57, 61, 64, 69, 73, 69, 64, 61] },
  C: { pad: [55, 60, 64, 67], bass: 48, fifth: 55, arp: [55, 60, 64, 67, 72, 67, 64, 60] },
  F: { pad: [57, 60, 65, 69], bass: 41, fifth: 48, arp: [57, 60, 65, 69, 72, 69, 65, 60] },
  G: { pad: [59, 62, 67, 71], bass: 43, fifth: 50, arp: [55, 59, 62, 67, 71, 67, 62, 59] },
};

// Lead lines as [beat offset in the 4-bar cycle, midi note, length in beats].
// A/B are the two source themes transposed down a whole tone; the pairs sit
// on the syncopated "and of 3 / and of 4" (offsets 2.5 and 3.5) so the second
// note anticipates the next bar's chord, as in the source performance.
// C, Lift, Bridge1/2 and Outro are answer/bridge material written for this
// version around the same chords and register.
const THEMES = {
  A: [[2.5, 68, 1.0], [3.5, 71, 0.9], [6.5, 72, 1.0], [7.5, 65, 0.9], [10.5, 67, 1.0], [11.5, 62, 2.2], [14.5, 65, 1.0], [15.5, 64, 2.6]],
  B: [[2.5, 69, 1.0], [3.5, 71, 0.9], [6.5, 72, 1.0], [7.5, 74, 1.0], [10.5, 76, 1.0], [11.5, 79, 1.6], [14.5, 81, 1.0], [15.5, 76, 2.4]],
  C: [[2.5, 76, 1.0], [3.5, 74, 0.9], [6.5, 72, 1.0], [7.5, 69, 0.9], [10.5, 69, 1.0], [11.5, 67, 1.0], [14.5, 65, 1.0], [15.5, 64, 2.6]],
  Lift: [[3.5, 83, 1.2], [6.5, 84, 1.5], [10.5, 79, 2.0], [15.5, 76, 2.6]],
  Bridge1: [[2.5, 69, 1.0], [3.5, 72, 0.9], [6.5, 71, 1.0], [7.5, 74, 0.9], [10.5, 73, 1.0], [11.5, 76, 1.8], [14.5, 79, 1.0], [15.5, 76, 2.4]],
  Bridge2: [[2.5, 72, 1.0], [3.5, 77, 0.9], [6.5, 74, 1.0], [7.5, 79, 0.9], [10.5, 76, 1.0], [11.5, 79, 1.0], [14.5, 74, 1.0], [15.5, 71, 2.4]],
  Outro: [[14.5, 65, 1.0], [15.5, 64, 2.6]],
};

// One entry per 4-bar cycle. e = [energy at first bar, energy at last bar],
// arp = octave shift of the arpeggio (-12 low, 0 middle, +12 high),
// lead = [bell, piano doubling, high bell octave, counter-line] mix.
const CYCLES = [
  { ch: 'ACFG', theme: null, e: [0.28, 0.36], arp: -12, arpMode: 'quarters', pulse: 0, lead: null },
  { ch: 'ACFG', theme: 'A', e: [0.42, 0.50], arp: -12, pulse: 0, lead: [0.55, 0.38, 0, 0] },
  { ch: 'ACFG', theme: 'B', e: [0.50, 0.60], arp: -12, pulse: 0, lead: [0.65, 0.50, 0, 0] },
  { ch: 'ACFG', theme: 'C', e: [0.50, 0.56], arp: 0, pulse: 0, lead: [0.40, 0.72, 0, 0] },
  { ch: 'ACFG', theme: 'A', e: [0.62, 0.70], arp: 0, pulse: 0, lead: [0.75, 0.55, 0, 0.25] },
  { ch: 'ACFG', theme: 'B', e: [0.72, 0.80], arp: 0, pulse: 1, lead: [0.85, 0.65, 0.30, 0.35] },
  { ch: 'ACFG', theme: 'Lift', e: [0.80, 0.86], arp: 0, pulse: 1, lead: [0.80, 0.35, 0.35, 0] },
  { ch: 'FGAC', theme: 'Bridge1', e: [0.56, 0.62], arp: 0, pulse: 0, lead: [0.50, 0.75, 0, 0] },
  { ch: 'FGCG', theme: 'Bridge2', e: [0.66, 0.80], arp: 0, pulse: 1, lead: [0.65, 0.75, 0.20, 0.30] },
  { ch: 'ACFG', theme: 'A', e: [0.86, 0.90], arp: 12, pulse: 1, lead: [0.90, 0.70, 0.40, 0.45] },
  { ch: 'ACFG', theme: 'B', e: [0.92, 0.90], arp: 12, pulse: 1, lead: [0.95, 0.75, 0.45, 0.50] },
  { ch: 'ACFG', theme: 'C', e: [0.74, 0.66], arp: 0, pulse: 1, lead: [0.55, 0.75, 0.15, 0] },
  { ch: 'ACFG', theme: 'A', e: [0.56, 0.50], arp: -12, pulse: 0, lead: [0.55, 0.40, 0, 0] },
  { ch: 'ACFG', theme: 'B', e: [0.44, 0.38], arp: -12, pulse: 0, lead: [0.50, 0.35, 0, 0] },
  { ch: 'ACFG', theme: 'Outro', e: [0.34, 0.24], arp: -12, arpMode: 'quarters', pulse: 0, lead: [0.35, 0.25, 0, 0] },
];

const PAD_PAN = [-0.35, 0.25, -0.12, 0.38, 0.1];
const ARP_ACC = [1.0, 0.62, 0.8, 0.58, 0.9, 0.6, 0.76, 0.56];

function buildEvents() {
  const ev = [];
  let bar = 0;
  for (const cyc of CYCLES) {
    const baseBar = bar, cs = baseBar * BAR;
    const chords = cyc.ch.split('');
    for (let b = 0; b < 4; b++) {
      const t0 = (baseBar + b) * BAR;
      const e = cyc.e[0] + (cyc.e[1] - cyc.e[0]) * (b / 3);
      const ch = CHORDS[chords[b]];
      // pad: four warm voices per bar, plus an airy top note when full
      for (let n = 0; n < ch.pad.length; n++) ev.push({ t: t0, k: 'pad', m: ch.pad[n], d: BAR, v: e, p: PAD_PAN[n] });
      if (e > 0.6) ev.push({ t: t0, k: 'pad', m: ch.pad[3] + 12, d: BAR, v: e * 0.7, p: 0.12, air: 1 });
      // bass: long root, with a soft fifth pickup from the fuller cycles on
      ev.push({ t: t0, k: 'bass', m: ch.bass, d: BAR * 0.96, v: e });
      if (e > 0.62) ev.push({ t: t0 + 2 * BEAT, k: 'bass', m: ch.fifth, d: 1.7 * BEAT, v: e * 0.55 });
      // music-box arpeggio
      const quarter = cyc.arpMode === 'quarters';
      const offs = quarter ? [0, 1, 2, 3] : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
      for (let k = 0; k < offs.length; k++) {
        const idx = quarter ? k * 2 : k;
        ev.push({ t: t0 + offs[k] * BEAT, k: 'arp', m: ch.arp[idx] + cyc.arp, v: e * ARP_ACC[idx], p: k % 2 ? 0.3 : -0.3 });
      }
      // 16th-note shimmer in the fuller cycles
      if (cyc.pulse && e >= 0.66) {
        for (let k = 0; k < 8; k++) ev.push({ t: t0 + (k + 0.5) * 0.5 * BEAT, k: 'arp', m: ch.arp[(k + 2) % 6] + 12, v: e * 0.42, p: k % 2 ? -0.45 : 0.45 });
      }
      // gentle heartbeat + shaker
      if (cyc.pulse) {
        ev.push({ t: t0, k: 'kick', v: e });
        ev.push({ t: t0 + 2 * BEAT, k: 'kick', v: e * 0.82 });
        for (const o of [0.5, 1.5, 2.5, 3.5]) ev.push({ t: t0 + o * BEAT, k: 'shaker', v: e * (o === 1.5 || o === 3.5 ? 0.9 : 0.65), p: o === 1.5 || o === 3.5 ? 0.3 : -0.3 });
      }
      bar++;
    }
    // counter-line: a soft chord tone on beat 2 of each bar in fuller cycles
    if (cyc.lead && cyc.lead[3] > 0) {
      for (let b = 0; b < 4; b++) {
        const ch = CHORDS[chords[b]];
        const e = cyc.e[0] + (cyc.e[1] - cyc.e[0]) * (b / 3);
        const t = cs + (b * 4 + 1) * BEAT, m = ch.pad[1] + 12;
        ev.push({ t, k: 'bell', m, d: 1.4 * BEAT, v: Math.min(1, e * cyc.lead[3] * 0.8), p: -0.25, soft: 1 });
        ev.push({ t, k: 'piano', m, d: 1.4 * BEAT, v: Math.min(1, e * cyc.lead[3] * 0.6), p: 0.2 });
      }
    }
    // lead theme: celesta bell + felt piano an octave below (+ high bell)
    if (cyc.theme && cyc.lead) {
      const [bellV, pianoV, octV] = cyc.lead;
      for (const [bo, m, d] of THEMES[cyc.theme]) {
        const t = cs + bo * BEAT;
        const e = cyc.e[0] + (cyc.e[1] - cyc.e[0]) * (Math.floor(bo / 4) / 3);
        ev.push({ t, k: 'bell', m, d: d * BEAT, v: Math.min(1, bellV * (0.82 + 0.22 * e)), p: -0.08 });
        if (pianoV > 0) ev.push({ t, k: 'piano', m: m - 12, d: d * BEAT, v: Math.min(1, pianoV * (0.8 + 0.25 * e)), p: 0.12 });
        if (octV > 0) ev.push({ t, k: 'bell', m: m + 12, d: d * BEAT, v: Math.min(1, octV * (0.7 + 0.3 * e)), p: 0.3, soft: 1 });
      }
    }
    // one slow wind swell per cycle
    ev.push({ t: cs, k: 'air', d: 4 * BAR + 1.5, v: (cyc.e[0] + cyc.e[1]) * 0.5, p: baseBar });
  }
  ev.sort((a, b) => a.t - b.t);
  return ev;
}

const EVENTS = buildEvents();
const TOTAL = CYCLES.length * 4 * BAR;

export function createHubMusic() {
  let ctx = null, master = null, timer = null, resumeTimer = null, running = false, noiseBuf = null, irBuf = null;
  let buses = null;
  let i = 0, base = 0;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function makeNoise() {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
  }

  // synthetic stereo room: decaying, darkened noise with a short pre-delay
  function makeIR() {
    const sr = ctx.sampleRate, len = Math.floor(sr * 2.8), buf = ctx.createBuffer(2, len, sr);
    const pre = Math.floor(sr * 0.018);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let n = 0; n < len; n++) {
        const t = n / len;
        const env = Math.pow(1 - t, 2.4) * (n < pre ? n / pre : 1);
        lp += 0.42 * (Math.random() * 2 - 1 - lp);
        d[n] = lp * env;
      }
    }
    return buf;
  }

  function panTo(node, pan) {
    if (!ctx.createStereoPanner) return node;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    node.connect(p);
    return p;
  }

  // ---------- voices ----------

  // short filtered noise burst: shaker, bell/piano "chiff"
  function noiseHit(t, dur, peak, { type = 'bandpass', freq = 4000, q = 1, pan = 0, dest = null } = {}) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g);
    panTo(g, pan).connect(dest || buses.drum);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.03);
  }

  // warm analog-style pad: triangle + detuned saw through a slow lowpass
  function pad(t, m, dur, vel, pan, high) {
    const f = midi(m);
    const peak = high ? 0.03 + 0.022 * vel : 0.06 + 0.05 * vel;
    const atk = high ? 1.1 : 0.75, rel = high ? 2.0 : 1.5;
    const g = ctx.createGain();
    const hold = Math.max(atk, dur - 0.1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk, dur) + rel);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    const cut = 420 + 620 * vel + f * (high ? 2.4 : 1.9);
    lp.frequency.setValueAtTime(Math.max(200, cut * 0.65), t);
    lp.frequency.linearRampToValueAtTime(Math.min(4800, cut), t + atk + 0.5);
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f; o1.detune.value = -6;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f; o2.detune.value = 7;
    const g1 = ctx.createGain(); g1.gain.value = 0.8;
    const g2 = ctx.createGain(); g2.gain.value = 0.32;
    o1.connect(g1); g1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    panTo(g, pan).connect(buses.pad);
    const stop = Math.max(atk, dur) + rel + 0.1;
    o1.start(t); o2.start(t); o1.stop(t + stop); o2.stop(t + stop);
  }

  // sub bass: sine root + triangle body + sine an octave below
  function bass(t, m, dur, vel) {
    const f = midi(m);
    const peak = 0.07 + 0.04 * vel;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.09);
    g.gain.linearRampToValueAtTime(peak * 0.7, t + Math.min(dur * 0.6, 1.6));
    g.gain.setValueAtTime(peak * 0.7, t + Math.max(0.1, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.55);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f;
    const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = f / 2;
    const g1 = ctx.createGain(); g1.gain.value = 1.0;
    const g2 = ctx.createGain(); g2.gain.value = 0.2;
    const g3 = ctx.createGain(); g3.gain.value = 0.32;
    o1.connect(g1); g1.connect(g); o2.connect(g2); g2.connect(g); o3.connect(g3); g3.connect(g);
    g.connect(buses.bass);
    for (const o of [o1, o2, o3]) { o.start(t); o.stop(t + dur + 0.65); }
  }

  // glass / celesta bell: decaying sine partials plus a tiny tine tick
  function bell(t, m, dur, vel, pan, soft) {
    const f = midi(m);
    const peak = soft ? 0.042 + 0.045 * vel : 0.07 + 0.08 * vel;
    const ring = Math.max(1.0, Math.min(2.8, 1.9 * Math.sqrt(440 / f))) * (0.85 + 0.3 * vel);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(peak * 0.32, t + ring * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    const partials = soft
      ? [[1, 1, 1], [2, 0.26, 0.6], [3, 0.08, 0.35]]
      : [[1, 1, 1], [2, 0.4, 0.7], [3, 0.17, 0.42], [4.2, 0.09, 0.26], [6.3, 0.04, 0.16]];
    for (const [mul, amp, dec] of partials) {
      const ff = f * mul; if (ff > 8500) continue;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = ff;
      const og = ctx.createGain();
      const dd = Math.max(0.08, ring * dec);
      og.gain.setValueAtTime(amp, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dd);
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dd + 0.05);
    }
    panTo(g, pan).connect(buses.lead);
    if (!soft) noiseHit(t, 0.022, peak * 0.09, { type: 'bandpass', freq: Math.min(6500, f * 4), q: 1.3, pan, dest: buses.lead });
  }

  // felt piano: soft additive partials with a quiet hammer tick
  function piano(t, m, dur, vel, pan) {
    const f = midi(m);
    const v = Math.max(0, Math.min(1, vel));
    const peak = 0.048 + 0.09 * v;
    const noteLen = Math.max(dur, 0.05);
    const ring = Math.min(2.4, Math.max(0.55, 1.25 * Math.sqrt(220 / f))) * (0.8 + 0.35 * v);
    const end = Math.max(noteLen * 0.75, ring);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.35, end));
    for (const [mul, amp] of [[1, 1], [2, 0.44], [3, 0.19], [4, 0.085], [5, 0.04]]) {
      const ff = f * mul * (1 + 0.0004 * mul * mul); if (ff > 6500) continue;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = ff;
      const og = ctx.createGain();
      const dd = Math.max(0.1, end / (1 + 0.7 * (mul - 1)));
      og.gain.setValueAtTime(amp, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dd);
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dd + 0.05);
    }
    panTo(g, pan).connect(buses.piano);
    noiseHit(t, 0.02, peak * 0.05, { type: 'bandpass', freq: Math.min(5000, 700 + f * 2.2), q: 0.9, pan, dest: buses.piano });
  }

  // music-box / kalimba pluck for the arpeggio
  function pluck(t, m, vel, pan) {
    const f = midi(m);
    const peak = 0.022 + 0.038 * vel;
    const dec = Math.max(0.35, Math.min(1.1, 0.95 * Math.sqrt(440 / f)));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(peak * 0.3, t + dec * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 4;
    const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = f * 2;
    const g1 = ctx.createGain(); g1.gain.value = 1.0;
    const g2 = ctx.createGain(); g2.gain.value = 0.34;
    const g3 = ctx.createGain(); g3.gain.value = 0.22;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(5200, f * 4.5); lp.Q.value = 0.5;
    o1.connect(g1); g1.connect(lp); o2.connect(g2); g2.connect(lp); o3.connect(g3); g3.connect(lp); lp.connect(g);
    panTo(g, pan).connect(buses.arp);
    for (const o of [o1, o2, o3]) { o.start(t); o.stop(t + dec + 0.05); }
  }

  // soft heartbeat thump
  function kick(t, vel) {
    const peak = 0.1 + 0.07 * vel;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(92, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g); g.connect(buses.drum);
    o.start(t); o.stop(t + 0.36);
  }

  // slow wind / room air swell with a faint high shimmer
  function air(t, dur, vel, seed) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.55;
    const f0 = 460 + 160 * Math.sin(seed * 0.9);
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.linearRampToValueAtTime(f0 * 1.35, t + dur * 0.5);
    bp.frequency.linearRampToValueAtTime(f0 * 0.85, t + dur);
    const g = ctx.createGain();
    const peak = 0.028 + 0.03 * vel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.42);
    g.gain.linearRampToValueAtTime(peak * 0.75, t + dur * 0.62);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g);
    panTo(g, Math.sin(seed * 1.7) * 0.5).connect(buses.pad);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200; hp.Q.value = 0.4;
    const g2 = ctx.createGain(); const peak2 = 0.004 + 0.007 * vel;
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(peak2, t + dur * 0.45);
    g2.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(hp); hp.connect(g2); g2.connect(buses.arp);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.1);
  }

  // ---------- mixer ----------
  function buildGraph() {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7200; lp.Q.value = 0.3;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 2.4; comp.attack.value = 0.012; comp.release.value = 0.28;
    master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.95, ctx.currentTime + 1.4);
    master.connect(lp); lp.connect(comp); comp.connect(ctx.destination);

    if (!irBuf) irBuf = makeIR();
    const conv = ctx.createConvolver(); conv.buffer = irBuf;
    const wet = ctx.createGain(); wet.gain.value = 0.62;
    conv.connect(wet); wet.connect(master);

    // dotted-eighth echo for bells and arps
    const dIn = ctx.createGain();
    const dly = ctx.createDelay(1.0); dly.delayTime.value = BEAT * 0.75;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2300; dlp.Q.value = 0.4;
    const dfb = ctx.createGain(); dfb.gain.value = 0.3;
    const dOut = ctx.createGain(); dOut.gain.value = 0.26;
    dIn.connect(dly); dly.connect(dlp); dlp.connect(dfb); dfb.connect(dly);
    panTo(dlp, -0.22).connect(dOut); dOut.connect(master); dOut.connect(conv);

    const dry = ctx.createGain(); dry.gain.value = 1.0; dry.connect(master);
    function bus(dryAmt, revAmt, dlyAmt, filterFreq) {
      const g = ctx.createGain();
      let tail = g;
      if (filterFreq) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq; f.Q.value = 0.4;
        g.connect(f); tail = f;
      }
      if (dryAmt) { const d = ctx.createGain(); d.gain.value = dryAmt; tail.connect(d); d.connect(dry); }
      if (revAmt) { const r = ctx.createGain(); r.gain.value = revAmt; tail.connect(r); r.connect(conv); }
      if (dlyAmt) { const e = ctx.createGain(); e.gain.value = dlyAmt; tail.connect(e); e.connect(dIn); }
      return g;
    }
    buses = {
      pad: bus(0.85, 0.55, 0, 0),
      bass: bus(1.0, 0.06, 0, 0),
      lead: bus(0.9, 0.5, 0.42, 0),
      piano: bus(0.85, 0.35, 0.1, 3600),
      arp: bus(0.8, 0.55, 0.5, 0),
      drum: bus(0.9, 0.12, 0, 0),
    };
  }

  function play(ev, t) {
    switch (ev.k) {
      case 'pad': pad(t, ev.m, ev.d, ev.v, ev.p, ev.air); break;
      case 'bass': bass(t, ev.m, ev.d, ev.v); break;
      case 'bell': bell(t, ev.m, ev.d, ev.v, ev.p, ev.soft); break;
      case 'piano': piano(t, ev.m, ev.d, ev.v, ev.p); break;
      case 'arp': pluck(t, ev.m, ev.v, ev.p); break;
      case 'kick': kick(t, ev.v); break;
      case 'shaker': noiseHit(t, 0.075, 0.012 + 0.02 * ev.v, { type: 'bandpass', freq: 5400, q: 0.8, pan: ev.p, dest: buses.drum }); break;
      case 'air': air(t, ev.d, ev.v, ev.p); break;
    }
  }

  // Web Audio state can start suspended (autoplay policy) or be interrupted by
  // the headset browser when the XR session opens; keep nudging it back to
  // "running" and never schedule notes while it is not running.
  function kick() {
    if (!ctx || ctx.state === 'running') return;
    try {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }

  function pump() {
    if (!running || !ctx || ctx.state !== 'running') return;
    // if the audio clock jumped ahead (e.g. after an interruption), keep our
    // place in the piece but re-anchor the loop start just ahead of "now"
    if (i < EVENTS.length && base + EVENTS[i].t < ctx.currentTime - 0.35) {
      base = ctx.currentTime + 0.08 - EVENTS[i].t;
    }
    const horizon = ctx.currentTime + 1.6;
    let guard = 0;
    while (guard++ < 400) {
      if (i >= EVENTS.length) {
        i = 0;
        base += TOTAL; // seamless loop: next pass starts right where we ended
      }
      const ev = EVENTS[i];
      const t = base + ev.t;
      if (t > horizon) break;
      play(ev, t);
      i++;
    }
  }

  function start() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC({ latencyHint: 'interactive' });
      }
    } catch { return; }
    kick();
    if (!running) {
      if (!noiseBuf) makeNoise();
      buildGraph();
      running = true;
      i = 0;
      base = ctx.currentTime + 0.35;
      if (ctx.addEventListener && !ctx.__hubMusicHooked) {
        ctx.__hubMusicHooked = true;
        ctx.addEventListener('statechange', () => { if (running) { kick(); pump(); } });
      }
      timer = setInterval(() => { kick(); pump(); }, 180);
      resumeTimer = setInterval(() => { kick(); pump(); }, 700);
    }
    pump();
  }

  function resume() {
    if (!running) return;
    kick();
    pump();
  }

  function stop() {
    if (!running) return;
    running = false;
    clearInterval(timer); timer = null;
    clearInterval(resumeTimer); resumeTimer = null;
    if (ctx && master) {
      const m = master, b = buses;
      try {
        m.gain.cancelScheduledValues(ctx.currentTime);
        m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
      } catch { /* ignore */ }
      setTimeout(() => {
        try { m.disconnect(); } catch { /* ignore */ }
        if (b) for (const k in b) { try { b[k].disconnect(); } catch { /* ignore */ } }
      }, 1100);
    }
  }

  return { start, stop, resume };
}
