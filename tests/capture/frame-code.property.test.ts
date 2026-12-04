import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { paintFrameCode } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { LEAD_IN, readFrameCode } from '../../src/capture/frameSeek';

/**
 * Feature: recorder-checks, frame code round trip.
 * The recorder's real `paintFrameCode` draws into a mock 2D context that rasterizes its fillStyle/fillRect calls
 * into a `width × 8` RGBA strip (lit 230, dark 15, as the example round-trip test uses), and `readFrameCode` reads
 * the strip back. Synthetic channel noise stands in for lossy video; no real canvas or codec is involved.
 */

const LIT = 230;
const DARK = 15;
const MAX_INDEX = 0xffffe; // 1048574, the last index the recorder hands out before LEAD_IN

/** How each colour channel of every strip pixel is perturbed before reading. */
type NoiseMode = 'uniform' | 'against' | 'up' | 'down';
interface Noise { mode: NoiseMode; seed: number }

/** Deterministic per-pixel PRNG so a failing case replays from its seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer amount in [-60, 60] for one channel. `against` pushes lit cells down and dark cells up by the full 60. */
function noiseAmount(noise: Noise, value: number, next: () => number): number {
  switch (noise.mode) {
    case 'up': return 60;
    case 'down': return -60;
    case 'against': return value >= 128 ? -60 : 60;
    case 'uniform': return Math.floor(next() * 121) - 60;
  }
}

/**
 * Paints `index` with the recorder's own `paintFrameCode` into a strip of `width × 8` pixels, optionally adds
 * per-channel noise, and returns what `readFrameCode` reads back.
 */
function paintStrip(width: number, index: number, noise?: Noise, height = 360): number {
  const strip = new Uint8ClampedArray(width * 8 * 4).fill(255); // white before painting, so the black fill must cover it
  const ctx = {
    fillStyle: '' as string,
    fillRect(x: number, y: number, w: number, h: number) {
      if (y < height || y + h > height + 8) throw new Error(`fillRect outside the code rows: y=${y} h=${h} height=${height}`);
      const level = this.fillStyle === 'white' ? LIT : this.fillStyle === 'black' ? DARK : NaN;
      if (Number.isNaN(level)) throw new Error(`unexpected fillStyle ${JSON.stringify(this.fillStyle)}`);
      for (let row = y - height; row < y - height + h; row++) {
        for (let col = Math.max(0, x); col < Math.min(width, x + w); col++) {
          const p = (row * width + col) * 4;
          strip.fill(level, p, p + 3);
          strip[p + 3] = 255;
        }
      }
    },
  };
  paintFrameCode(ctx as unknown as CanvasRenderingContext2D, width, height, index);
  if (noise) {
    const next = mulberry32(noise.seed);
    for (let p = 0; p < strip.length; p += 4) {
      for (let c = 0; c < 3; c++) strip[p + c] = strip[p + c] + noiseAmount(noise, strip[p + c], next);
    }
  }
  return readFrameCode(strip, width);
}

const evenWidth = fc.integer({ min: 80, max: 960 }).map((n) => n * 2);
const pictureHeight = fc.integer({ min: 1, max: 540 }).map((n) => n * 2);
const frameIndex = fc.integer({ min: 0, max: MAX_INDEX });
const noiseArb: fc.Arbitrary<Noise> = fc.record({
  mode: fc.constantFrom<NoiseMode>('uniform', 'against', 'up', 'down'),
  seed: fc.integer({ min: 0, max: 0xffffffff }),
});

/** Throws with the seed, the shrink path and the shrunk case when a property fails. */
function seedReporter<Ts extends unknown[]>(name: string) {
  return (details: fc.RunDetails<Ts>): void => {
    if (!details.failed) return;
    throw new Error(
      `${name} failed. seed=${details.seed} path=${details.counterexamplePath} ` +
        `counterexample=${JSON.stringify(details.counterexample)}\n` +
        `${details.errorInstance instanceof Error ? details.errorInstance.message : String(details.errorInstance)}`,
    );
  };
}

describe('frame code (recorder paintFrameCode → app readFrameCode)', () => {
  // Feature: recorder-checks, Property 1: the frame number survives the picture under noise
  // **Validates: Requirements 1.1, 1.2**
  it('Property 1: any index 0..1048574 at any even width 160..1920 reads back as itself, with or without ±60 channel noise', () => {
    fc.assert(
      fc.property(evenWidth, pictureHeight, frameIndex, fc.option(noiseArb, { nil: undefined }), (width, height, index, noise) => {
        expect(paintStrip(width, index, noise, height), `width ${width}, index ${index}, noise ${JSON.stringify(noise)}`).toBe(index);
      }),
      { numRuns: 300, reporter: seedReporter<[number, number, number, Noise | undefined]>('Property 1') },
    );
  });

  // Feature: recorder-checks, Property 2: the lead-in is never a frame index
  // **Validates: Requirements 1.3**
  it('Property 2: LEAD_IN reads back as LEAD_IN, never as an index 0..1048574, with or without ±60 channel noise', () => {
    fc.assert(
      fc.property(evenWidth, pictureHeight, fc.option(noiseArb, { nil: undefined }), (width, height, noise) => {
        const read = paintStrip(width, LEAD_IN, noise, height);
        expect(read, `width ${width}, noise ${JSON.stringify(noise)}`).toBe(LEAD_IN);
        expect(read >= 0 && read <= MAX_INDEX).toBe(false);
      }),
      { numRuns: 200, reporter: seedReporter<[number, number, Noise | undefined]>('Property 2') },
    );
  });
});
