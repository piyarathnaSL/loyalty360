// Cinema sound for the intro, synthesized with the Web Audio API (nothing to download).
// Cues follow the intro timeline in seconds:
//   0.0  ignition: a warm sub-bass swell
//   0.3  warp: rising filtered noise with a harmonic whoosh
//   impact (4.2 in 3D, 3.1 in 2D): a riser into a punchy sub-drop and a shimmering gold chime chord
//   exit: a fast, airy upward whoosh (portal)
// Browsers only allow audio after the visitor has interacted with the page. Before that the
// intro plays silently, and the remaining cues start at the first click or key press.

let ctx = null;
let noiseBuf = null;
let verbBuf = null;
let live = 0; // sessions currently playing; the context is suspended when none are

const hasActivation = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !hasActivation()) return null;
  ctx = new AC();
  // 2 s of white noise, reused by every whoosh and hit
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const n = noiseBuf.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  // a 2.8 s decaying stereo tail for the reverb
  const len = Math.floor(ctx.sampleRate * 2.8);
  verbBuf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = verbBuf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return ctx;
}

// Call from inside a click or key handler: creates or wakes the audio context.
export function unlockIntroSound() {
  const c = audio();
  if (c && c.state !== 'running') c.resume().catch(() => {});
  return c;
}

// ---------- building blocks ----------
function env(param, t, points) {
  // points: [[time offset, value], ...]; the first sets the start value
  param.setValueAtTime(points[0][1], t + points[0][0]);
  for (let i = 1; i < points.length; i++) param.linearRampToValueAtTime(points[i][1], t + points[i][0]);
}

function tone(out, type, freq, t, dur) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
  return { o, g };
}

function noise(out, t, dur, filterType, freq, q = 1) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
  return { f, g };
}

// ---------- the cues ----------
function ignition(bus, t) {
  const a = tone(bus.dry, 'sine', 38, t, 2.2);
  a.o.frequency.exponentialRampToValueAtTime(52, t + 1.4);
  env(a.g.gain, t, [[0, 0], [0.55, 0.6], [1.2, 0.35], [2.2, 0]]);
  const b = tone(bus.dry, 'sine', 76, t, 1.8);
  b.o.frequency.exponentialRampToValueAtTime(104, t + 1.4);
  env(b.g.gain, t, [[0, 0], [0.5, 0.14], [1.8, 0]]);
  const air = noise(bus.wet, t, 1.6, 'lowpass', 300, 0.7);
  env(air.g.gain, t, [[0, 0], [0.6, 0.08], [1.6, 0]]);
}

function warp(bus, t) {
  const n = noise(bus.dry, t, 2.1, 'bandpass', 280, 1.4);
  n.f.frequency.exponentialRampToValueAtTime(4200, t + 1.0);
  n.f.frequency.exponentialRampToValueAtTime(900, t + 2.1);
  env(n.g.gain, t, [[0, 0], [0.8, 0.32], [1.1, 0.26], [2.1, 0]]);
  // two detuned saws an octave apart, swept open: the "harmonic" part of the whoosh
  [110, 220.6].forEach((f0) => {
    const s = tone(bus.wet, 'sawtooth', f0, t, 2.0);
    s.o.frequency.exponentialRampToValueAtTime(f0 * 4, t + 1.0);
    s.o.frequency.exponentialRampToValueAtTime(f0 * 2, t + 2.0);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 1.0);
    lp.frequency.exponentialRampToValueAtTime(600, t + 2.0);
    s.g.disconnect();
    s.g.connect(lp).connect(bus.wet);
    env(s.g.gain, t, [[0, 0], [0.9, 0.05], [2.0, 0]]);
  });
}

function riser(bus, t, len) {
  const n = noise(bus.wet, t, len, 'highpass', 500, 0.8);
  n.f.frequency.exponentialRampToValueAtTime(6000, t + len);
  env(n.g.gain, t, [[0, 0], [len - 0.05, 0.16], [len, 0]]);
}

// metallic partials (inharmonic, like a struck bar) for each note of the chord
const PARTIALS = [1, 2.76, 5.4, 8.93];
const CHORD = [440, 554.37, 659.25, 830.61, 1108.73]; // A major 7 with the octave on top

function impact(bus, t) {
  // sub-drop
  const sub = tone(bus.dry, 'sine', 130, t, 1.9);
  sub.o.frequency.exponentialRampToValueAtTime(30, t + 0.9);
  env(sub.g.gain, t, [[0, 0], [0.012, 1], [0.45, 0.6], [1.9, 0]]);
  // punch: a short filtered noise hit
  const hit = noise(bus.wet, t, 0.5, 'lowpass', 2400, 0.6);
  hit.f.frequency.exponentialRampToValueAtTime(200, t + 0.4);
  env(hit.g.gain, t, [[0, 0], [0.005, 0.7], [0.5, 0]]);
  // shimmering gold chime chord, notes strummed a few ms apart
  CHORD.forEach((f0, i) => {
    const at = t + 0.03 + i * 0.035;
    PARTIALS.forEach((p, k) => {
      const c = tone(bus.wet, 'sine', f0 * p, at, 3.6 - k * 0.6);
      c.g.gain.setValueAtTime(0, at);
      c.g.gain.linearRampToValueAtTime(0.05 / (k + 1), at + 0.006);
      c.g.gain.exponentialRampToValueAtTime(0.0001, at + 3.5 - k * 0.6);
      // gentle vibrato makes it shimmer
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5 + i * 0.7;
      const depth = ctx.createGain();
      depth.gain.value = f0 * p * 0.003;
      lfo.connect(depth).connect(c.o.frequency);
      lfo.start(at);
      lfo.stop(at + 3.6);
    });
  });
}

function portalWhoosh(bus, t) {
  const n = noise(bus.wet, t, 0.95, 'bandpass', 500, 1.1);
  n.f.frequency.exponentialRampToValueAtTime(9000, t + 0.8);
  env(n.g.gain, t, [[0, 0], [0.55, 0.45], [0.95, 0]]);
  const s = tone(bus.dry, 'sine', 180, t, 0.9);
  s.o.frequency.exponentialRampToValueAtTime(1600, t + 0.85);
  env(s.g.gain, t, [[0, 0], [0.5, 0.1], [0.9, 0]]);
}

// ---------- a playback session, one per intro run ----------
// startIntroSound({ impactAt, muted }) -> { setMuted, portal, stop }
export function startIntroSound({ impactAt = 4.2, muted = false } = {}) {
  const t0 = performance.now();
  let isMuted = muted;
  let scheduled = false;
  let exiting = false;
  let stopped = false;
  let bus = null;

  const makeBus = () => {
    const out = ctx.createGain();
    out.gain.value = isMuted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    out.connect(comp).connect(ctx.destination);
    // cues (cut short on exit) and effects (the exit whoosh) mix into `out`
    const cues = ctx.createGain();
    const fx = ctx.createGain();
    cues.connect(out);
    fx.connect(out);
    const verb = ctx.createConvolver();
    verb.buffer = verbBuf;
    const verbGain = ctx.createGain();
    verbGain.gain.value = 0.55;
    verb.connect(verbGain).connect(out);
    const lane = (into) => {
      const wet = ctx.createGain();
      wet.connect(into);
      wet.connect(verb);
      return { dry: into, wet };
    };
    return { out, comp, cues, fx, cueLane: lane(cues), fxLane: lane(fx) };
  };

  const schedule = () => {
    if (stopped || scheduled || isMuted || !ctx || ctx.state !== 'running') return;
    scheduled = true;
    live += 1;
    bus = makeBus();
    // sound unlocked only as the intro leaves (e.g. by "Skip"): just the exit whoosh
    if (exiting) {
      bus.cues.gain.value = 0;
      portalWhoosh(bus.fxLane, ctx.currentTime + 0.01);
      return;
    }
    const offset = (performance.now() - t0) / 1000;
    const base = ctx.currentTime + 0.03 - offset;
    const cues = [
      [0, ignition],
      [0.3, warp],
      [impactAt - 0.85, (b, t) => riser(b, t, 0.85)],
      [impactAt, impact],
    ];
    cues.forEach(([at, cue]) => {
      if (at >= offset - 0.05) cue(bus.cueLane, base + at);
    });
  };

  const wake = () => {
    const c = unlockIntroSound();
    if (!c) return;
    if (c.state === 'running') schedule();
    else c.resume().then(schedule).catch(() => {});
  };

  // no interaction yet: start the remaining cues on the first one that unlocks audio
  // (a touch only counts on release, so `click` covers phones)
  const GESTURES = ['pointerdown', 'click', 'keydown'];
  const unlisten = () => GESTURES.forEach((e) => window.removeEventListener(e, onGesture, true));
  function onGesture() {
    if (!hasActivation()) return;
    unlisten();
    wake();
  }
  GESTURES.forEach((e) => window.addEventListener(e, onGesture, true));
  wake();

  return {
    setMuted(m) {
      isMuted = m;
      if (bus) bus.out.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.06);
      if (!m) wake();
    },
    portal() {
      if (exiting || stopped) return;
      exiting = true;
      if (isMuted || !bus) return;
      const now = ctx.currentTime;
      bus.cues.gain.setTargetAtTime(0, now, 0.08);
      portalWhoosh(bus.fxLane, now + 0.01);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      unlisten();
      if (!bus) return;
      const b = bus;
      b.out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => {
        b.comp.disconnect();
        live -= 1;
        if (live === 0 && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, 900);
    },
  };
}
