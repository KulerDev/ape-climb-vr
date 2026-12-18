// Original procedural soundtrack for the hub: a warm, dreamy elevator-jazz /
// cozy "doors" loop (soft electric-piano chords + arpeggios, round bass, sparse
// bell melody) synthesised with Web Audio. No audio files, no third-party music.
export function createHubMusic() {
  let ctx = null, master = null, timer = null, running = false;
  const BPM = 72, BEAT = 60 / BPM, BAR = BEAT * 4;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // 8-bar progression: Fmaj7 | Dm7 | Gm7 | C9 | Fmaj7 | Dm7 | Bbmaj7 | C9
  const CHORDS = [
    [53, 57, 60, 64],
    [50, 53, 57, 60],
    [55, 58, 62, 65],
    [48, 52, 55, 58, 62],
    [53, 57, 60, 64],
    [50, 53, 57, 60],
    [46, 50, 53, 57],
    [48, 52, 55, 58, 62],
  ];
  const BASS = [41, 38, 43, 36, 41, 38, 46, 36];
  // [bar, beat, midi note, length in beats]
  const MELODY = [
    [0, 1.5, 72, 1.0], [0, 3.0, 69, 1.0],
    [1, 2.0, 65, 1.5],
    [2, 1.0, 70, 1.0], [2, 2.5, 74, 1.2],
    [3, 1.5, 72, 1.5],
    [4, 1.0, 76, 1.0], [4, 2.5, 74, 1.0], [4, 3.5, 72, 0.8],
    [5, 1.5, 69, 1.2],
    [6, 1.0, 65, 1.0], [6, 2.5, 67, 1.0], [6, 3.5, 69, 1.2],
    [7, 1.0, 74, 1.8],
  ];
  const ARP = [0, 1, 2, 3, 2, 1, 2, 3];

  function tone(t, freq, dur, type, peak, { attack = 0.01, release = 0.4, detune = 0 } = {}) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);
    const a = Math.min(attack, dur * 0.5);
    const r = Math.min(release, dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - r));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function scheduleBar(bar, t0) {
    const chord = CHORDS[bar % CHORDS.length];
    // warm sustained pad (slightly detuned triangle pair)
    for (let i = 0; i < chord.length; i++) {
      tone(t0 + i * 0.03, midi(chord[i]), BAR * 0.98, 'triangle', 0.030, { attack: 0.7, release: BAR * 0.45 });
      tone(t0 + i * 0.03, midi(chord[i]), BAR * 0.98, 'sine', 0.016, { attack: 0.9, release: BAR * 0.45, detune: 5 });
    }
    // dreamy bell arpeggio on 8th notes
    for (let i = 1; i < 8; i++) {
      const note = chord[ARP[i] % chord.length] + 12;
      tone(t0 + i * BEAT / 2 + (i % 2 ? 0.012 : 0), midi(note), 0.6, 'sine', 0.040, { attack: 0.006, release: 0.5 });
      tone(t0 + i * BEAT / 2 + (i % 2 ? 0.012 : 0), midi(note), 0.35, 'triangle', 0.014, { attack: 0.004, release: 0.3 });
    }
    // round bass root + soft octave
    const root = BASS[bar % BASS.length];
    tone(t0, midi(root), BEAT * 2.6, 'triangle', 0.10, { attack: 0.025, release: 1.0 });
    tone(t0 + BEAT * 2, midi(root), BEAT * 1.7, 'sine', 0.075, { attack: 0.03, release: 0.8 });
    // sparse melody
    for (const [b, beat, note, len] of MELODY) {
      if (b !== bar % 8) continue;
      tone(t0 + beat * BEAT, midi(note), len * BEAT, 'sine', 0.070, { attack: 0.02, release: Math.min(0.8, len * BEAT * 0.6) });
      tone(t0 + beat * BEAT, midi(note + 12), len * BEAT, 'triangle', 0.012, { attack: 0.03, release: Math.min(0.6, len * BEAT * 0.5) });
    }
  }

  function start() {
    if (running) return;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    ctx.resume().catch(() => {});
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2100;
    lp.Q.value = 0.3;
    master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 2.0);
    master.connect(lp).connect(ctx.destination);
    running = true;
    let bar = 0;
    let nextBar = ctx.currentTime + 0.2;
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
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
      } catch { /* ignore */ }
      setTimeout(() => { try { m.disconnect(); } catch { /* ignore */ } }, 900);
      master = null;
    }
  }

  return { start, stop };
}
