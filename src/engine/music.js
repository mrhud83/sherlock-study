// A violin, synthesised: no recordings, so nothing to license. Two slightly detuned sawtooth
// voices through a violin-body filter bank, with a delayed vibrato, a whisper of bow noise, slow
// legato envelopes and a small room reverb. The tune is an original air in D minor.
//
//   const v = createViolin(); v.play(); v.stop(); v.bow() -> {dir, progress} for the bow arm.

// [midi note, beats] — an original melancholy air, slow, in 3/4
const AIR = [
  [69, 1], [74, 2], [72, 1], [70, 1], [69, 1], [67, 2], [69, 1], [65, 3],
  [64, 1], [65, 1], [67, 1], [69, 2], [74, 1], [73, 2], [76, 1], [74, 3],
  [77, 1.5], [76, 0.5], [74, 1], [72, 1], [70, 1], [69, 1], [70, 1], [69, 1], [67, 1], [69, 3],
  [74, 1], [77, 1], [81, 1], [79, 1.5], [77, 0.5], [76, 1], [77, 1], [76, 1], [73, 1], [74, 3], [0, 2],
];
const BPM = 62;

export function createViolin() {
  let ctx = null, master = null, timer = 0, startAt = 0, playing = false;
  const schedule = [];   // [{t0, t1, dir}] for the bow

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    // a small panelled room: a short noise-tail impulse
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const verb = ctx.createConvolver(); verb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    const dry = ctx.createGain(); dry.gain.value = 0.8;
    master.connect(dry).connect(ctx.destination);
    master.connect(verb).connect(wet).connect(ctx.destination);
  }

  function body() {
    // the resonances of a violin's body and bridge, then a soft top
    const nodes = [
      ['peaking', 280, 1.2, 5], ['peaking', 460, 1.6, 4], ['peaking', 1050, 1.8, 2],
      ['peaking', 2900, 1.4, 6], ['lowpass', 5200, 0.7, 0],
    ].map(([type, f, q, g]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; });
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return [nodes[0], nodes[nodes.length - 1]];
  }

  function note(midi, t, dur) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const [inp, out] = body();
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.16, t + 0.09);
    env.gain.linearRampToValueAtTime(0.13, t + 0.3);
    env.gain.setValueAtTime(0.13, t + dur - 0.12);
    env.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08);
    out.connect(env).connect(master);
    // vibrato arrives a moment after the note does
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.4;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.5, dur * 0.5));
    lfo.connect(depth);
    for (const det of [-4, 3]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = f; o.detune.value = det;
      depth.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = 0.5;
      o.connect(g).connect(inp);
      o.start(t); o.stop(t + dur + 0.2);
    }
    // bow noise: a breath of filtered hiss on each stroke
    const n = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * (dur + 0.2)), ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 3; bp.Q.value = 1.5;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.012, t); ng.gain.linearRampToValueAtTime(0.004, t + 0.25);
    n.connect(bp).connect(ng).connect(env);
    n.start(t); n.stop(t + dur + 0.2);
    lfo.start(t); lfo.stop(t + dur + 0.2);
  }

  function queue(from) {
    const beat = 60 / BPM;
    while (schedule.length && schedule[0].t1 < ctx.currentTime - 2) schedule.shift();
    let t = from, dir = 1;
    for (const [m, b] of AIR) {
      const dur = b * beat;
      if (m) note(m, t, dur);
      schedule.push({ t0: t, t1: t + dur, dir: m ? (dir = -dir) : 0 });
      t += dur;
    }
    return t;
  }

  return {
    play() {
      if (!ctx) build();
      ctx.resume();
      playing = true;
      schedule.length = 0;
      startAt = ctx.currentTime + 0.15;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 0.4);
      let end = queue(startAt);
      clearInterval(timer);
      timer = setInterval(() => {                       // keep playing, round again, while seated
        if (playing && ctx.currentTime > end - 4) end = queue(end + 1.2);
      }, 1000);
    },
    stop() {
      playing = false;
      clearInterval(timer);
      if (!ctx) return;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      setTimeout(() => { if (!playing) ctx.suspend(); }, 900);
    },
    /** Where the bow is: dir (+1 down-bow, -1 up-bow, 0 resting) and progress 0..1 through the stroke. */
    bow() {
      if (!ctx || !playing) return { dir: 0, progress: 0 };
      const t = ctx.currentTime;
      for (const s of schedule) if (t >= s.t0 && t < s.t1) return { dir: s.dir, progress: (t - s.t0) / (s.t1 - s.t0) };
      return { dir: 0, progress: 0 };
    },
  };
}
