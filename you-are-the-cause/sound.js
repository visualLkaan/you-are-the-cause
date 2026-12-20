// noprotect
// sound.js — Sound: recordings (if uploaded), built-in horn, brakes, crowd and engine rumble.

// ---------------------------------------------------------------- sound (made in the browser, no files)
// ---- real recordings -------------------------------------------------------------
// Upload sound files to the sketch (p5 editor: "+" next to Sketch Files → Upload file)
// with exactly these names. Any file that's missing is simply skipped.
// Horns: car horns. Big horns: truck / bus horns. Crowd: distant booing / shouting. Brakes: tyre squeal.
const SOUND_FILES = {
  horn: ["horn1.mp3", "horn2.mp3", "horn3.mp3", "horn4.mp3"],
  bighorn: ["truckhorn1.mp3", "truckhorn2.mp3"],
  crowd: ["crowd1.mp3", "crowd2.mp3"],
  brake: ["brake1.mp3"],
  // one horn per kind of vehicle (upload into the "sounds" folder). A missing one falls back to horn / bighorn above.
  hornCar: ["sounds/horn_car.wav"],        // cars
  hornTaxi: ["sounds/horn_taxi.wav"],      // taxis: the double honk
  hornSmall: ["sounds/horn_small.wav"],    // small sports cars and motorbikes
  hornBus: ["sounds/horn_bus.wav"],        // buses
  hornTruck: ["sounds/horn_truck.wav"],    // trucks
  bell: ["sounds/bell_scooter.wav"],       // e-scooters ring a bell
};
const samples = {};
for (const g of Object.keys(SOUND_FILES)) samples[g] = [];
// which recording each vehicle type uses, and how its pitch is shifted (1 = as recorded)
const HORN_OF = {
  car: ["hornCar", 1], pickup: ["hornCar", 0.9], monster: ["hornCar", 0.85], taxi: ["hornTaxi", 1],
  smallcar: ["hornSmall", 1], motorbike: ["hornSmall", 1.25], bus: ["hornBus", 1], truck: ["hornTruck", 1], scooter: ["bell", 1],
};
const BIG_TYPES = ["bus", "truck"];

function startAudio() {
  if (audio.started) {
    if (audio.ctx.state !== "running") audio.ctx.resume();
    return;
  }
  const c = (audio.ctx = new (window.AudioContext || window.webkitAudioContext)());
  audio.master = c.createGain();
  audio.master.gain.value = 0.7;
  audio.master.connect(c.destination);

  // a short street reverb so sounds sit in a space
  audio.reverb = c.createConvolver();
  audio.reverb.buffer = makeImpulse(c, 1.6, 3);
  const wet = c.createGain(); wet.gain.value = 0.22;
  audio.reverb.connect(wet).connect(audio.master);
  audio.street = c.createGain();
  audio.street.connect(audio.master);
  audio.street.connect(audio.reverb);
  // far-away bus for the crowd: muffled, with an echo off the buildings
  audio.far = c.createBiquadFilter(); audio.far.type = "lowpass"; audio.far.frequency.value = 2200;
  const farDry = c.createGain(); farDry.gain.value = 0.5;
  const echo = c.createDelay(1.0); echo.delayTime.value = 0.28;
  const fb = c.createGain(); fb.gain.value = 0.3;
  const echoOut = c.createGain(); echoOut.gain.value = 0.35;
  audio.far.connect(farDry).connect(audio.master);
  audio.far.connect(audio.reverb);
  audio.far.connect(echo); echo.connect(fb).connect(echo); echo.connect(echoOut).connect(audio.master);

  // engine rumble: low filtered noise that grows with traffic
  const src = c.createBufferSource(); src.buffer = noiseBuffer(c, 2); src.loop = true;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 140;
  audio.rumble = c.createGain(); audio.rumble.gain.value = 0;
  src.connect(lp).connect(audio.rumble).connect(audio.master);
  src.start();

  audio.drive = makeDriveCurve(3);
  audio.started = true;
  loadSamples();
  audio.ctx.resume();
}

async function loadSamples() {
  for (const group of Object.keys(SOUND_FILES)) {
    for (const name of SOUND_FILES[group]) {
      try {
        const res = await fetch(name);
        if (!res.ok) continue;
        const buf = await audio.ctx.decodeAudioData(await res.arrayBuffer());
        samples[group].push(buf);
      } catch (e) { /* file not uploaded: skip it */ }
    }
  }
  audio.loaded = Object.values(samples).reduce((a, l) => a + l.length, 0);
}

function noiseBuffer(c, seconds) {
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function makeImpulse(c, seconds, decay) {
  const len = c.sampleRate * seconds;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function makeDriveCurve(k) {
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curve;
}

// how long the horn is pressed: about half short taps, the rest held down, some for a long time
function hornPattern(big) {
  const r = random();
  if (r < 0.3) return [[0, random(0.12, 0.22)]];
  if (r < 0.5) return [[0, random(0.12, 0.18)], [random(0.25, 0.35), random(0.12, 0.2)]];
  if (r < 0.75) return [[0, random(0.5, 0.9)]];
  return [[0, random(1.2, big ? 3.0 : 2.4)]];
}

// the driver who honks: mostly one who is standing or braking on screen (impatient), else anyone on screen
function honker() {
  const seen = vehicles.filter((v) => v.px > 0 && v.px < width && v.py > 0 && v.py < height);
  const waiting = seen.filter((v) => v.braking || v.v < 0.2 * road.s);
  const pool = waiting.length && random() < 0.85 ? waiting : seen;
  return pool.length ? random(pool) : null;
}

// one horn, from a driver on the map: that vehicle's own recording if uploaded, otherwise the
// general car / truck recordings, otherwise the built-in horn. It sounds from where the vehicle is.
function horn() {
  let v = honker();
  if (v && v.type === "scooter" && random() < 0.6) v = honker(); // bells are rarer than horns
  const kind = v ? HORN_OF[v.type] || ["hornCar", 1] : null;
  const big = v ? BIG_TYPES.includes(v.type) : random() < 0.15;
  const c = audio.ctx, t = c.currentTime + random(0, 0.05);
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  if (pan) pan.pan.value = v ? constrain((v.px / width) * 2 - 1, -0.9, 0.9) : random(-0.8, 0.8);
  const dist = random(0.45, 1); // 1 = close
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2500 + 6000 * dist;
  const out = c.createGain(); out.gain.value = dist;
  lp.connect(out);
  if (pan) out.connect(pan).connect(audio.street); else out.connect(audio.street);

  const own = kind && samples[kind[0]].length ? samples[kind[0]] : null;
  const pool = own || (big && samples.bighorn.length ? samples.bighorn : samples.horn.length ? samples.horn : samples.bighorn);
  const rate = own ? kind[1] : 1;
  // a bell is rung, not held: always short rings
  // the taxi recording is already a double honk: it is played once, whole
  const pattern = kind && kind[0] === "bell" ? [[0, 0.6]] : own && kind[0] === "hornTaxi" ? [[0, -1]] : hornPattern(big);
  for (const [start, dur] of pattern) {
    if (pool.length) playHornSample(random(pool), t + start, dur, lp, rate);
    else synthHorn(big, t + start, dur, lp);
  }
}

// plays a recording for `dur` seconds: cut short for a tap, looped in its middle for a long press
function playHornSample(buf, t0, dur, dest, rate = 1) {
  const c = audio.ctx;
  const s = c.createBufferSource(); s.buffer = buf;
  s.playbackRate.value = rate * random(0.94, 1.06); // every car's horn a bit different
  if (dur < 0) dur = buf.duration / s.playbackRate.value - 0.05; // -1 = the whole recording
  if (dur > buf.duration * 0.9) {
    s.loop = true; s.loopStart = buf.duration * 0.25; s.loopEnd = buf.duration * 0.75;
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.55, t0 + 0.01);
  g.gain.setValueAtTime(0.55, t0 + dur);
  g.gain.linearRampToValueAtTime(0, t0 + dur + 0.04);
  s.connect(g).connect(dest);
  s.start(t0, 0); s.stop(t0 + dur + 0.06);
}

// built-in horn (used only when no recordings are uploaded): a low, buzzy two-tone electric horn
// with a little wobble so it isn't a clean note
function synthHorn(big, t0, dur, dest) {
  const c = audio.ctx;
  const f = big ? random(170, 230) : random(380, 450);
  const ratio = big ? random(1.18, 1.26) : random(1.2, 1.28);
  const shaper = c.createWaveShaper(); shaper.curve = audio.drive;
  const f1 = c.createBiquadFilter(); f1.type = "peaking"; f1.frequency.value = big ? 900 : 1500; f1.Q.value = 2; f1.gain.value = 8;
  const f2 = c.createBiquadFilter(); f2.type = "peaking"; f2.frequency.value = big ? 1800 : 3000; f2.Q.value = 3; f2.gain.value = 5;
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = big ? 90 : 220;
  const env = c.createGain();
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(0.13, t0 + 0.012);
  env.gain.setValueAtTime(0.13, t0 + dur);
  env.gain.linearRampToValueAtTime(0, t0 + dur + 0.035);
  shaper.connect(f1).connect(f2).connect(hp).connect(env).connect(dest);
  // slow random wobble in pitch, like a real diaphragm
  const wob = c.createOscillator(); wob.type = "triangle"; wob.frequency.value = random(5, 9);
  const wg = c.createGain(); wg.gain.value = f * 0.004; wob.connect(wg);
  for (const [mult, g] of [[1, 0.55], [ratio, 0.45]]) {
    const o = c.createOscillator(); o.type = "square";
    const fo = f * mult * (1 + random(-0.01, 0.01));
    o.frequency.setValueAtTime(fo * 0.97, t0);
    o.frequency.linearRampToValueAtTime(fo, t0 + 0.05);
    wg.connect(o.frequency);
    const og = c.createGain(); og.gain.value = g;
    o.connect(og).connect(shaper);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  wob.start(t0); wob.stop(t0 + dur + 0.05);
}

function brake() {
  const c = audio.ctx, t = c.currentTime;
  if (samples.brake.length) {
    const s = c.createBufferSource(); s.buffer = random(samples.brake);
    s.playbackRate.value = random(0.9, 1.1);
    const g = c.createGain(); g.gain.value = random(0.3, 0.6);
    s.connect(g).connect(audio.street); s.start(t);
    return;
  }
  const o = c.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(random(2600, 3400), t);
  o.frequency.linearRampToValueAtTime(random(2100, 2600), t + 0.7);
  const lfo = c.createOscillator(); lfo.frequency.value = 28;
  const lg = c.createGain(); lg.gain.value = 70; lfo.connect(lg).connect(o.frequency);
  const g = c.createGain(); g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.04, t + 0.05); g.gain.linearRampToValueAtTime(0, t + 0.75);
  o.connect(g).connect(audio.street);
  o.start(t); lfo.start(t); o.stop(t + 0.8); lfo.stop(t + 0.8);
}

// distant crowd (boos, shouting): only from a recording, so it never sounds artificial
function crowd(state) {
  if (!samples.crowd.length) return;
  const c = audio.ctx, t = c.currentTime;
  const s = c.createBufferSource(); s.buffer = random(samples.crowd);
  s.playbackRate.value = random(0.92, 1.05);
  const g = c.createGain();
  const level = state === "GRIDLOCK" ? random(0.35, 0.6) : random(0.15, 0.3);
  const len = min(s.buffer.duration, random(2, 5));
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.4);
  g.gain.setValueAtTime(level, t + len - 0.8);
  g.gain.linearRampToValueAtTime(0, t + len);
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  if (pan) { pan.pan.value = random(-0.7, 0.7); s.connect(g).connect(pan).connect(audio.far); } else s.connect(g).connect(audio.far);
  s.start(t, random(0, max(0, s.buffer.duration - len))); s.stop(t + len);
}

function queueBrakeSound() { next.brakeWanted = true; }

function updateSound(state) {
  if (!audio.started || !audio.on) return;
  const now = millis();
  const busy = { FLOWING: 0.04, BUSY: 0.08, JAMMED: 0.12, GRIDLOCK: 0.16 }[state];
  audio.rumble.gain.setTargetAtTime(busy, audio.ctx.currentTime, 0.5);
  // irregular gaps so horns never fall into a rhythm
  const hornRate = { FLOWING: [9000, 16000], BUSY: [3500, 8000], JAMMED: [1000, 3200], GRIDLOCK: [250, 1300] }[state];
  if (now > next.horn) {
    horn();
    if (state === "GRIDLOCK" && random() < 0.3) horn(); // two drivers at once
    next.horn = now + random(hornRate[0], hornRate[1]) * random(0.5, 1.5);
  }
  const crowdRate = { JAMMED: [8000, 14000], GRIDLOCK: [4000, 8000] }[state];
  if (crowdRate && now > next.shout) { crowd(state); next.shout = now + random(crowdRate[0], crowdRate[1]); }
  if (next.brakeWanted && now > next.brake) { brake(); next.brake = now + 900; }
  next.brakeWanted = false;
}
