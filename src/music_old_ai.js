// Original procedural soundtrack for the hub: a bouncy, swung lounge-jazz
// number in the spirit of old elevator music (walking upright bass, ride
// cymbal, brushed snare, comping piano, a reedy lead and an elevator ding).
// 24 bars in F, 138 BPM, swung eighths, synthesised with Web Audio only —
// no audio files, no third-party recordings.
export function createHubMusic() {
  let ctx = null, master = null, timer = null, resumeTimer = null, running = false, noiseBuf = null;
  let bar = 0, nextBar = 0;
  const BPM = 138, BEAT = 60 / BPM, BAR = BEAT * 4, FORM = 24;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // notated eighth-note offbeats are pushed late for the swing feel
  const swing = (b) => {
    const w = Math.floor(b), f = b - w;
    return f === 0.5 ? w + 0.64 : b;
  };
  const at = (t0, beat) => t0 + swing(beat) * BEAT;

  const CHORDS = {
    F6:  { root: 41, third: 4, notes: [53, 57, 60, 62] },
    D9:  { root: 38, third: 4, notes: [50, 54, 57, 60, 64] },
    G9:  { root: 43, third: 4, notes: [55, 59, 62, 65, 69] },
    C9:  { root: 36, third: 4, notes: [48, 52, 55, 58, 62] },
    A7:  { root: 45, third: 4, notes: [45, 49, 52, 55, 58] },
    D7:  { root: 38, third: 4, notes: [50, 54, 57, 60] },
    G7:  { root: 43, third: 4, notes: [53, 55, 59, 62] },
    C7:  { root: 36, third: 4, notes: [48, 52, 55, 58] },
    Bb9: { root: 46, third: 4, notes: [50, 53, 56, 60, 62] },
    Am7: { root: 45, third: 3, notes: [55, 60, 64, 67] },
    Eb9: { root: 39, third: 4, notes: [51, 55, 58, 61, 65] },
    F7:  { root: 41, third: 4, notes: [53, 57, 60, 63, 69] },
    Bb7: { root: 46, third: 4, notes: [58, 62, 65, 68] },
  };

  // A1 | A2 | B — a cheerful head with a bluesy bridge
  const FORM_BARS = [
    'F6', 'D9', 'G9', 'C9', 'A7', 'D7', 'G7', 'C7',
    'F6', 'Bb9', 'Am7', 'D7', 'G7', 'C7', 'F6', 'C7',
    'F7', 'Bb7', 'Bb7', 'Eb9', 'Am7', 'D7', 'G7', 'C7',
  ];

  // [bar, notated beat, midi, length in beats] — the main riff, stated twice
  // and then answered by the bridge
  const MELODY = [
    // A1
    [0, 0.5, 69, 0.5], [0, 1, 72, 0.5], [0, 1.5, 74, 1], [0, 2.5, 72, 0.5], [0, 3, 69, 0.5], [0, 3.5, 72, 0.5],
    [1, 0, 74, 0.5], [1, 0.5, 76, 0.5], [1, 1, 78, 1], [1, 2, 74, 0.5], [1, 2.5, 72, 0.5], [1, 3, 69, 1],
    [2, 0.5, 71, 0.5], [2, 1, 74, 0.5], [2, 1.5, 79, 1], [2, 2.5, 77, 0.5], [2, 3, 74, 0.5], [2, 3.5, 71, 0.5],
    [3, 0, 72, 0.5], [3, 0.5, 76, 0.5], [3, 1, 79, 1], [3, 2, 76, 0.5], [3, 2.5, 74, 0.5], [3, 3, 72, 0.5], [3, 3.5, 70, 0.5],
    [4, 0, 69, 0.5], [4, 0.5, 73, 0.5], [4, 1, 76, 1], [4, 2, 79, 0.5], [4, 2.5, 76, 0.5], [4, 3, 73, 0.5], [4, 3.5, 76, 0.5],
    [5, 0, 78, 1], [5, 1, 74, 0.5], [5, 1.5, 72, 0.5], [5, 2, 69, 0.5], [5, 2.5, 66, 0.5], [5, 3, 69, 0.5], [5, 3.5, 74, 0.5],
    [6, 0, 71, 0.5], [6, 0.5, 74, 0.5], [6, 1, 77, 0.5], [6, 1.5, 79, 1], [6, 2.5, 77, 0.5], [6, 3, 74, 0.5], [6, 3.5, 71, 0.5],
    [7, 0, 72, 0.5], [7, 0.5, 70, 0.5], [7, 1, 67, 0.5], [7, 1.5, 64, 1.5], [7, 3.5, 67, 0.5],
    // A2, a little higher
    [8, 0, 72, 0.5], [8, 0.5, 74, 0.5], [8, 1, 77, 0.5], [8, 1.5, 79, 0.5], [8, 2, 77, 0.5], [8, 2.5, 74, 0.5], [8, 3, 72, 1],
    [9, 0.5, 70, 0.5], [9, 1, 74, 0.5], [9, 1.5, 77, 1], [9, 2.5, 75, 0.5], [9, 3, 74, 0.5], [9, 3.5, 70, 0.5],
    [10, 0, 72, 0.5], [10, 0.5, 76, 0.5], [10, 1, 79, 1], [10, 2, 76, 0.5], [10, 2.5, 72, 0.5], [10, 3, 69, 1],
    [11, 0.5, 66, 0.5], [11, 1, 69, 0.5], [11, 1.5, 72, 0.5], [11, 2, 74, 0.5], [11, 2.5, 76, 0.5], [11, 3, 78, 1],
    [12, 0, 79, 0.5], [12, 0.5, 77, 0.5], [12, 1, 74, 0.5], [12, 1.5, 71, 0.5], [12, 2, 74, 0.5], [12, 2.5, 77, 0.5], [12, 3, 79, 1],
    [13, 0.5, 76, 0.5], [13, 1, 72, 0.5], [13, 1.5, 70, 0.5], [13, 2, 67, 0.5], [13, 2.5, 70, 0.5], [13, 3, 72, 1],
    [14, 0, 69, 0.5], [14, 0.5, 72, 0.5], [14, 1, 74, 0.5], [14, 1.5, 77, 1], [14, 2.5, 74, 0.5], [14, 3, 72, 1],
    [15, 0.5, 70, 0.5], [15, 1, 72, 0.5], [15, 1.5, 76, 0.5], [15, 2, 79, 1.5],
    // B, longer notes over the IV/iv changes
    [16, 0, 77, 1], [16, 1, 81, 0.5], [16, 1.5, 79, 0.5], [16, 2, 77, 0.5], [16, 2.5, 75, 0.5], [16, 3, 72, 1],
    [17, 0, 74, 0.5], [17, 0.5, 77, 0.5], [17, 1, 82, 1], [17, 2, 81, 0.5], [17, 2.5, 77, 0.5], [17, 3, 74, 1],
    [18, 0.5, 75, 0.5], [18, 1, 77, 0.5], [18, 1.5, 74, 0.5], [18, 2, 70, 0.5], [18, 2.5, 74, 0.5], [18, 3, 77, 1],
    [19, 0, 79, 0.5], [19, 0.5, 77, 0.5], [19, 1, 75, 0.5], [19, 1.5, 74, 0.5], [19, 2, 70, 1.5],
    [20, 0, 72, 0.5], [20, 0.5, 76, 0.5], [20, 1, 81, 1], [20, 2, 79, 0.5], [20, 2.5, 76, 0.5], [20, 3, 72, 1],
    [21, 0.5, 69, 0.5], [21, 1, 72, 0.5], [21, 1.5, 74, 0.5], [21, 2, 78, 1], [21, 3, 74, 0.5], [21, 3.5, 72, 0.5],
    [22, 0, 71, 0.5], [22, 0.5, 74, 0.5], [22, 1, 79, 0.5], [22, 1.5, 77, 0.5], [22, 2, 74, 0.5], [22, 2.5, 71, 0.5], [22, 3, 67, 1],
    [23, 0.5, 67, 0.5], [23, 1, 70, 0.5], [23, 1.5, 72, 0.5], [23, 2, 76, 0.5], [23, 2.5, 79, 0.5], [23, 3, 76, 0.5], [23, 3.5, 72, 0.5],
  ];

  // ---------- voices ----------
  function tone(t, freq, dur, type, peak, { attack = 0.01, release = 0.25, detune = 0, filter = 0 } = {}) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);
    const a = Math.min(attack, dur * 0.45);
    const r = Math.min(release, dur * 0.75);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - r));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filter) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = filter; lp.Q.value = 0.5;
      osc.connect(lp).connect(g).connect(master);
    } else {
      osc.connect(g).connect(master);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // two-operator FM: electric piano / bell
  function fm(t, freq, dur, peak, { ratio = 1, index = 1.1, attack = 0.004, release = 0.2, hold = 0.26 } = {}) {
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.setValueAtTime(freq, t);
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.setValueAtTime(freq * ratio, t);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * index, t);
    mg.gain.exponentialRampToValueAtTime(Math.max(0.001, freq * index * 0.05), t + Math.min(dur * 0.65, 0.35));
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * hold), t + attack + 0.06);
    g.gain.setValueAtTime(Math.max(0.0001, peak * hold), t + Math.max(attack + 0.06, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g).connect(master);
    car.start(t); mod.start(t);
    car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  function noise(t, dur, peak, { type = 'highpass', freq = 6500, q = 0.7 } = {}) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = type; filt.frequency.setValueAtTime(freq, t); filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
  }

  function bass(t, freq, dur, peak) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(420, t + Math.min(dur * 0.8, 0.4));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(peak * 0.55, t + 0.13);
    g.gain.setValueAtTime(peak * 0.55, t + Math.max(0.14, dur - 0.07));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [type, mul, gain] of [['triangle', 1, 1], ['sine', 0.5, 0.55]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq * mul, t);
      o.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    }
    g.connect(lp).connect(master);
    // finger/string click
    noise(t, 0.035, peak * 0.16, { type: 'bandpass', freq: 900, q: 1.4 });
  }

  // reedy sax-ish lead: detuned saw + triangle through a filter, delayed vibrato
  function sax(t, freq, dur, peak) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 2.2;
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.linearRampToValueAtTime(2600, t + 0.05);
    lp.frequency.linearRampToValueAtTime(1700, t + Math.max(0.1, Math.min(dur * 0.6, 0.5)));
    const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.setValueAtTime(freq, t);
    const tri = ctx.createOscillator(); tri.type = 'triangle'; tri.frequency.setValueAtTime(freq, t);
    const mix = ctx.createGain(); mix.gain.value = 1;
    const sawG = ctx.createGain(); sawG.gain.value = 0.42;
    saw.connect(sawG).connect(mix);
    tri.connect(mix);
    // slight scoop into the note
    for (const o of [saw, tri]) {
      o.frequency.setValueAtTime(freq * 0.978, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    }
    // vibrato fades in after the attack
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.setValueAtTime(0, t + 0.16);
    depth.gain.linearRampToValueAtTime(15, t + 0.42);
    lfo.connect(depth);
    depth.connect(saw.detune); depth.connect(tri.detune);
    const a = Math.min(0.035, dur * 0.3);
    const r = Math.min(0.11, dur * 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak * 0.9, t + Math.max(a, dur - r));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mix.connect(lp).connect(g).connect(master);
    saw.start(t); tri.start(t); lfo.start(t);
    const end = t + dur + 0.06;
    saw.stop(end); tri.stop(end); lfo.stop(end);
  }

  function ride(t, peak) {
    noise(t, 0.19, peak, { type: 'highpass', freq: 6800, q: 0.9 });
    for (const f of [3520, 5210]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * 0.22, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.18);
    }
  }

  function hat(t, peak) {
    noise(t, 0.055, peak, { type: 'bandpass', freq: 3200, q: 1.6 });
  }

  function snare(t, peak) {
    noise(t, 0.075, peak, { type: 'bandpass', freq: 1850, q: 1.1 });
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(190, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * 0.5, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + 0.1);
  }

  function kick(t, peak) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g).connect(master);
    osc.start(t); osc.stop(t + 0.24);
  }

  // two-note elevator "ding-dong"; also used as a soft bell accent
  function ding(t, freq, peak) {
    fm(t, freq, 1.5, peak, { ratio: 3.01, index: 0.55, attack: 0.003, release: 1.2, hold: 0.05 });
    fm(t, freq * 2, 0.9, peak * 0.35, { ratio: 2.01, index: 0.4, attack: 0.003, release: 0.7, hold: 0.04 });
  }

  // ---------- one bar ----------
  const COMP_A = [[0, 0.6, 0.050], [1.5, 0.4, 0.036], [2.5, 0.55, 0.044], [3.5, 0.3, 0.030]];
  const COMP_B = [[0, 1.1, 0.046], [2.5, 0.4, 0.040], [3.5, 0.35, 0.034]];

  function scheduleBar(bar, t0) {
    const idx = bar % FORM;
    const name = FORM_BARS[idx];
    const chord = CHORDS[name];
    const next = CHORDS[FORM_BARS[(idx + 1) % FORM]];
    const t = (beat) => at(t0, beat);

    // sparse organ pad, lets the piano breathe
    if (idx % 2 === 0) {
      for (const n of chord.notes) {
        tone(t(0), midi(n - 12), BAR * 1.05, 'triangle', 0.013, { attack: 0.22, release: BAR * 0.5, detune: 4, filter: 1400 });
      }
    }

    // comping piano: Charleston-ish pattern, alternating bars
    const comp = idx % 2 === 0 ? COMP_A : COMP_B;
    for (const [beat, len, vel] of comp) {
      for (let i = 0; i < chord.notes.length; i++) {
        const n = chord.notes[i];
        fm(t(beat) + i * 0.006, midi(n), len * BEAT + 0.05, vel * (i === 0 ? 0.75 : 1), { index: 1.35, ratio: 1, hold: 0.22 });
      }
    }

    // walking upright bass on every beat
    const R = chord.root;
    const N = next.root;
    const third = R + chord.third;
    const fifth = R + 7;
    const octave = R + 12;
    const approach = N >= 39 ? N - 1 : N + 1;
    const line = idx % 4 < 2
      ? [R, third, fifth, approach]
      : [R, fifth, octave, approach];
    for (let b = 0; b < 4; b++) {
      const note = Math.max(33, Math.min(52, line[b]));
      bass(t(b), midi(note), BEAT * 0.92, b === 0 ? 0.135 : 0.105);
    }

    // drums: ride spang-a-lang, hi-hat foot on 2 & 4, brushes, light kick
    const rideHits = [[0, 0.030], [1, 0.020], [1.5, 0.026], [2, 0.024], [3, 0.020], [3.5, 0.026]];
    for (const [beat, vel] of rideHits) ride(t(beat), vel);
    hat(t(1), 0.020); hat(t(3), 0.020);
    kick(t(0), 0.070); kick(t(2), 0.052);
    snare(t(1.5), 0.016);
    snare(t(3.5), 0.014);
    if (idx % 4 === 3) snare(t(2.5), 0.028);

    // fills and section swells
    if (idx % 8 === 0 && idx !== 0) {
      noise(t(0), 0.5, 0.028, { type: 'highpass', freq: 4200, q: 0.6 });
      ride(t(0), 0.040);
    }
    if (idx === 0) {
      ding(t(0), midi(89), 0.020);        // high ding
      ding(t(0) + 0.34, midi(84), 0.016); // lower dong
    }

    // lead
    for (const [b, beat, note, len] of MELODY) {
      if (b !== idx) continue;
      sax(t(beat), midi(note), len * BEAT * 0.94 + 0.05, 0.060);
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
    // if the audio clock jumped ahead (e.g. after an interruption), skip the gap
    if (nextBar < ctx.currentTime - 0.05) nextBar = ctx.currentTime + 0.08;
    while (nextBar < ctx.currentTime + 1.2) {
      scheduleBar(bar, nextBar);
      bar++;
      nextBar += BAR;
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
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.35;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -15; comp.knee.value = 16; comp.ratio.value = 2.6; comp.attack.value = 0.008; comp.release.value = 0.22;
      master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 1.2);
      master.connect(lp).connect(comp).connect(ctx.destination);
      running = true;
      bar = 0;
      nextBar = ctx.currentTime + 0.3;
      if (ctx.addEventListener) {
        ctx.addEventListener('statechange', () => { if (running) { kick(); pump(); } });
      }
      timer = setInterval(() => { kick(); pump(); }, 200);
      resumeTimer = setInterval(() => { kick(); pump(); }, 600);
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
      const m = master;
      try {
        m.gain.cancelScheduledValues(ctx.currentTime);
        m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      } catch { /* ignore */ }
      setTimeout(() => { try { m.disconnect(); } catch { /* ignore */ } }, 900);
      master = null;
    }
  }

  return { start, stop, resume };
}
