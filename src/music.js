// Original procedural soundtrack for the hub: a warm lounge / "elevator jazz"
// bossa loop with electric-piano comping, a round walking bass, soft brush
// shaker, lush pads, bell arpeggios and a two-part melody. 16 bars, 82 BPM,
// synthesised with Web Audio only — no audio files, no third-party recordings.
export function createHubMusic() {
  let ctx = null, master = null, timer = null, running = false, noiseBuf = null;
  const BPM = 82, BEAT = 60 / BPM, BAR = BEAT * 4;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const at = (t0, beat) => t0 + beat * BEAT;

  // 16-bar form: A (Fmaj9 Dm9 Gm9 C13 | Am7 Dm9 Bbmaj9 C7sus) twice, varied in A2
  const PROG = [
    { chord: [53, 57, 60, 64, 67], bass: 41 },          // Fmaj9
    { chord: [50, 53, 57, 60, 64], bass: 38 },          // Dm9
    { chord: [55, 58, 62, 65, 69], bass: 43 },          // Gm9
    { chord: [48, 52, 55, 58, 62, 69], bass: 36 },      // C13
    { chord: [45, 52, 55, 60, 64], bass: 45 },          // Am7
    { chord: [50, 53, 57, 60, 64], bass: 38 },          // Dm9
    { chord: [46, 50, 53, 57, 60, 64], bass: 46 },      // Bbmaj9
    { chord: [48, 53, 55, 58, 62], bass: 36 },          // C7sus
    { chord: [53, 57, 60, 64, 67], bass: 41 },          // Fmaj9
    { chord: [50, 53, 57, 60, 64], bass: 38 },          // Dm9
    { chord: [55, 58, 62, 65, 69], bass: 43 },          // Gm9
    { chord: [48, 52, 55, 58, 62, 69], bass: 36 },      // C13
    { chord: [46, 50, 53, 57, 60, 64], bass: 46 },      // Bbmaj9
    { chord: [55, 59, 62, 65, 69], bass: 43 },          // G13
    { chord: [50, 54, 57, 60, 64], bass: 38 },          // D9
    { chord: [48, 53, 55, 58, 62], bass: 36 },          // C7sus
  ];

  // [bar, beat, midi, length in beats]
  const MELODY = [
    // A1 — gentle, sparse
    [0, 0.5, 72, 0.5], [0, 1, 69, 1], [0, 2.5, 67, 0.5], [0, 3, 69, 0.9],
    [1, 1, 65, 1.4], [1, 2.5, 69, 0.5], [1, 3, 72, 0.9],
    [2, 0.5, 74, 0.9], [2, 1.5, 72, 0.5], [2, 2.5, 70, 1.4],
    [3, 1, 67, 0.9], [3, 2, 64, 0.5], [3, 2.5, 67, 1.4],
    [4, 0.5, 69, 0.5], [4, 1, 72, 1.4], [4, 2.5, 76, 0.5], [4, 3, 74, 0.9],
    [5, 0.5, 72, 0.9], [5, 1.5, 69, 1.4], [5, 3, 65, 0.8],
    [6, 1, 70, 0.5], [6, 1.5, 69, 0.5], [6, 2, 67, 0.9], [6, 3, 65, 0.9],
    [7, 1, 67, 1.8],
    // A2 — climbing, a bit busier
    [8, 0.5, 76, 0.5], [8, 1, 74, 0.5], [8, 1.5, 72, 0.9], [8, 2.5, 69, 0.5], [8, 3, 72, 0.9],
    [9, 1, 77, 0.9], [9, 2, 74, 0.9], [9, 3, 72, 0.5], [9, 3.5, 69, 0.5],
    [10, 0.5, 74, 0.5], [10, 1, 72, 0.5], [10, 1.5, 70, 0.9], [10, 2.5, 69, 0.5], [10, 3, 70, 0.9],
    [11, 1, 67, 1.4], [11, 2.5, 72, 0.5], [11, 3, 76, 0.9],
    [12, 0.5, 74, 0.9], [12, 1.5, 72, 0.5], [12, 2, 69, 0.9], [12, 3, 65, 0.9],
    [13, 0.5, 67, 0.5], [13, 1, 70, 0.5], [13, 1.5, 74, 0.9], [13, 2.5, 71, 0.5], [13, 3, 74, 0.9],
    [14, 1, 77, 0.9], [14, 2, 74, 0.5], [14, 2.5, 70, 1.4],
    [15, 0.5, 69, 0.5], [15, 1, 67, 0.9], [15, 2, 64, 1.6],
  ];

  // ---------- synth voices ----------
  function tone(t, freq, dur, type, peak, { attack = 0.01, release = 0.25, detune = 0 } = {}) {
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
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // two-operator FM: gives a soft electric-piano / mallet bell
  function fm(t, freq, dur, peak, { ratio = 1, index = 1.1, attack = 0.005, release = 0.22, hold = 0.3 } = {}) {
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.setValueAtTime(freq, t);
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.setValueAtTime(freq * ratio, t);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * index, t);
    mg.gain.exponentialRampToValueAtTime(Math.max(0.001, freq * index * 0.06), t + Math.min(dur * 0.7, 0.4));
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * hold), t + attack + 0.07);
    g.gain.setValueAtTime(Math.max(0.0001, peak * hold), t + Math.max(attack + 0.07, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g).connect(master);
    car.start(t); mod.start(t);
    car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  function noise(t, dur, peak, { type = 'highpass', freq = 6500, q = 0.7 } = {}) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = type; filt.frequency.setValueAtTime(freq, t); filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
  }

  function kick(t, peak) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(g).connect(master);
    osc.start(t); osc.stop(t + 0.3);
  }

  // ---------- arranging one bar ----------
  function scheduleBar(bar, t0) {
    const { chord, bass } = PROG[bar % 16];
    const second = bar % 16 >= 8;
    const t = (beat) => at(t0, beat);

    // lush sustained pad
    for (let i = 0; i < chord.length; i++) {
      tone(t(0) + i * 0.025, midi(chord[i]), BAR * 0.98, 'triangle', 0.022, { attack: 0.55, release: BAR * 0.42 });
      tone(t(0) + i * 0.025, midi(chord[i]), BAR * 0.98, 'sine', 0.013, { attack: 0.8, release: BAR * 0.45, detune: 6 });
    }

    // electric-piano comping: laid-back bossa syncopation
    const comp = [[0, 0.95, 0.050], [1.5, 0.55, 0.028], [2.5, 0.7, 0.040], [3.5, 0.5, 0.024]];
    for (const [beat, len, vel] of comp) {
      for (let i = 0; i < chord.length; i++) {
        fm(t(beat) + i * 0.008, midi(chord[i]), len * BEAT, vel * (i === 0 ? 1.1 : 0.8), { index: 1.25, ratio: 1, hold: 0.28 });
      }
    }

    // round bass: root, fifth, octave, fifth bossa figure
    const bassLine = [[0, 0, 1.05, 0.115], [1.5, 7, 0.55, 0.085], [2, 12, 0.7, 0.085], [3.5, 7, 0.5, 0.075]];
    for (const [beat, off, len, vel] of bassLine) {
      const m = bass + off;
      tone(t(beat), midi(m), len * BEAT + 0.12, 'triangle', vel, { attack: 0.018, release: 0.22 });
      tone(t(beat), midi(m - 12 < 28 ? m : m - 12), len * BEAT + 0.1, 'sine', vel * 0.5, { attack: 0.025, release: 0.2 });
    }

    // soft bossa percussion: brushed shaker on 8ths, light kick on 1 and 2.5, rim on 2 and 4
    for (let i = 0; i < 8; i++) {
      const vel = i % 2 === 0 ? 0.012 : 0.020;
      noise(t(i * 0.5), 0.07, vel, { type: 'bandpass', freq: 7200, q: 0.8 });
    }
    kick(t(0), 0.075);
    kick(t(2.5), 0.045);
    noise(t(1), 0.05, 0.028, { type: 'bandpass', freq: 1900, q: 2.5 });
    noise(t(3), 0.05, 0.024, { type: 'bandpass', freq: 1900, q: 2.5 });

    // bell arpeggio layer (softer in A1, full in A2)
    const arp = second ? [0, 1, 2, 3, 4, 3, 2, 1] : [null, 1, null, 2, null, 3, null, 2];
    for (let i = 0; i < 8; i++) {
      if (arp[i] === null) continue;
      const note = chord[arp[i] % chord.length] + 12;
      fm(t(i * 0.5) + (i % 2 ? 0.012 : 0), midi(note), 0.55, second ? 0.030 : 0.022, { ratio: 2, index: 0.7, hold: 0.2 });
    }

    // melody: warm sine lead doubled an octave below by a soft triangle
    for (const [b, beat, note, len] of MELODY) {
      if (b !== bar % 16) continue;
      const dur = len * BEAT + 0.1;
      tone(t(beat), midi(note), dur, 'sine', 0.058, { attack: 0.03, release: Math.min(0.5, dur * 0.55) });
      tone(t(beat) + 0.012, midi(note), dur, 'triangle', 0.022, { attack: 0.05, release: Math.min(0.45, dur * 0.5) });
      fm(t(beat), midi(note + 12), dur * 0.8, 0.010, { ratio: 2, index: 0.6, hold: 0.15 });
    }
  }

  function start() {
    if (running) return;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    ctx.resume().catch(() => {});
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3800; lp.Q.value = 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.2);
    master.connect(lp).connect(comp).connect(ctx.destination);
    running = true;
    let bar = 0;
    let nextBar = ctx.currentTime + 0.25;
    const pump = () => {
      if (!running) return;
      while (nextBar < ctx.currentTime + 1.2) {
        scheduleBar(bar, nextBar);
        bar++;
        nextBar += BAR;
      }
    };
    pump();
    timer = setInterval(pump, 250);
  }

  function stop() {
    if (!running) return;
    running = false;
    clearInterval(timer);
    timer = null;
    if (ctx && master) {
      const m = master;
      try {
        m.gain.cancelScheduledValues(ctx.currentTime);
        m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
      } catch { /* ignore */ }
      setTimeout(() => { try { m.disconnect(); } catch { /* ignore */ } }, 1000);
      master = null;
    }
  }

  return { start, stop };
}
