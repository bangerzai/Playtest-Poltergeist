// Generates the three replay sounds as deterministic procedural PCM (16-bit mono WAV, 44.1 kHz).
// No external assets. Re-running produces byte-identical files.
//
//   node scripts/gen-replay-sounds.mjs            writes public/sound/replay-{cloth,rewind,bell}.wav
//   node scripts/gen-replay-sounds.mjs --check    regenerates in memory and reports peak, RMS, length, edges
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'public', 'sound');

/** Small deterministic PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ band-pass biquad (constant skirt gain), processed in place. */
function bandpass(x, freqAt, q) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const f = freqAt(i);
    const w = (2 * Math.PI * f) / RATE;
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = alpha / a0, b2 = -alpha / a0;
    const a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
    const y = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
}

/** Raised-cosine fade in over `a` seconds and out over the last `r` seconds. */
function edges(x, a, r) {
  const na = Math.max(1, Math.round(a * RATE));
  const nr = Math.max(1, Math.round(r * RATE));
  for (let i = 0; i < na && i < x.length; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / na);
  for (let i = 0; i < nr && i < x.length; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / nr);
  return x;
}

function normalise(x, peakDb) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const target = 10 ** (peakDb / 20);
  const g = peak > 0 ? target / peak : 0;
  for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}

/** Cloth: an ivory sheet catching air. Band-passed noise whose centre lifts then settles, with a soft
 * flutter, a fast swell and a long airy tail. 0.62 s, peak -12 dBFS. */
function cloth() {
  const n = Math.round(0.62 * RATE);
  const r = rng(0x1c0e1);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  bandpass(x, (i) => {
    const t = i / RATE;
    return 900 + 1700 * Math.exp(-((t - 0.11) ** 2) / 0.006) + 500 * (1 - t / 0.62);
  }, 0.9);
  const flutter = rng(0xf1a7);
  let wob = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    // Envelope: 45 ms swell to full, then an exponential settle.
    const env = t < 0.045 ? t / 0.045 : Math.exp(-(t - 0.045) / 0.16);
    // Flutter: a slowly wandering 14-22 Hz tremor, as cloth ripples.
    if (i % 64 === 0) wob = 0.85 * wob + 0.15 * (flutter() * 2 - 1);
    const am = 0.78 + 0.22 * Math.sin(2 * Math.PI * (17 + 5 * wob) * t);
    x[i] *= env * am;
  }
  return normalise(edges(x, 0.004, 0.06), -12);
}

/** Rewind: a tape spool played backwards. A forward "spool stop" (sharp start, falling whirr with capstan
 * ticks and hiss) is built, then reversed, so it swells up and rises in pitch to an abrupt stop. 0.42 s,
 * peak -15 dBFS. */
function rewind() {
  const n = Math.round(0.42 * RATE);
  const r = rng(0x7a9e);
  const x = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = 140 + 520 * Math.exp(-t / 0.12); // forward: falling whirr
    phase += (2 * Math.PI * f) / RATE;
    // Soft-cornered sawtooth from a few harmonics, plus hiss.
    const saw = Math.sin(phase) - 0.5 * Math.sin(2 * phase) + 0.33 * Math.sin(3 * phase) - 0.25 * Math.sin(4 * phase);
    const hiss = (r() * 2 - 1) * 0.35;
    // Capstan ticks at a rate that follows the whirr.
    const tick = Math.sin(phase / 7) > 0.995 ? 0.9 : 0;
    const env = Math.exp(-t / 0.13);
    x[i] = (0.55 * saw + hiss + tick) * env;
  }
  bandpass(x, () => 1500, 0.7);
  x.reverse(); // the reversed tape character: rising swell into a hard stop
  return normalise(edges(x, 0.01, 0.008), -15);
}

/** Bell: one warm strike with two partials. The fundamental (E4, 329.63 Hz) rings long; the second partial
 * (2.4 x, slightly inharmonic, warm rather than bright) is quieter and fades sooner. A 3 ms soft strike and a
 * gentle beat on the upper partial. 1.6 s, peak -13 dBFS. */
function bell() {
  const n = Math.round(1.6 * RATE);
  const x = new Float64Array(n);
  const f1 = 329.63;
  const f2 = f1 * 2.4;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const strike = Math.min(1, t / 0.003);
    const p1 = Math.sin(2 * Math.PI * f1 * t) * Math.exp(-t / 0.55);
    const p2 = Math.sin(2 * Math.PI * f2 * t) * Math.exp(-t / 0.22) * 0.42 * (1 + 0.08 * Math.sin(2 * Math.PI * 3.1 * t));
    x[i] = strike * (p1 + p2);
  }
  return normalise(edges(x, 0.0015, 0.25), -13);
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const SOUNDS = { 'replay-cloth.wav': cloth, 'replay-rewind.wav': rewind, 'replay-bell.wav': bell };

export function build() {
  return Object.fromEntries(Object.entries(SOUNDS).map(([name, make]) => [name, wav(make())]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = build();
  if (process.argv.includes('--check')) {
    for (const [name, buf] of Object.entries(files)) {
      const n = (buf.length - 44) / 2;
      let peak = 0, sum = 0;
      for (let i = 0; i < n; i++) {
        const v = buf.readInt16LE(44 + i * 2) / 32768;
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      console.log(JSON.stringify({ name, seconds: +(n / RATE).toFixed(3), peakDb: +(20 * Math.log10(peak)).toFixed(2), rmsDb: +(10 * Math.log10(sum / n)).toFixed(2), first: buf.readInt16LE(44), last: buf.readInt16LE(buf.length - 2), sha256: createHash('sha256').update(buf).digest('hex').slice(0, 16) }));
    }
  } else {
    mkdirSync(outDir, { recursive: true });
    for (const [name, buf] of Object.entries(files)) writeFileSync(join(outDir, name), buf);
    console.log(`wrote ${Object.keys(files).length} files to public/sound`);
  }
}
