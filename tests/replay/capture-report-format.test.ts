import { describe, expect, it } from 'vitest';
import { parseCapture } from '../../src/capture/format';
import { makeCapture } from './capture-fixture';

const rect = { t: 0, x: 2, y: 3, width: 4, height: 5 };
const sign = { name: 'sign', space: 'world', samples: [rect] };
const cases: [string, object, string][] = [
  ['null world', { world: null }, 'world unit'],
  ['empty unit', { world: { unit: '', yUp: true } }, 'world unit'],
  ['bad yUp', { world: { unit: 'm', yUp: 0 } }, 'boolean yUp'],
  ['non-list camera', { camera: {} }, 'sample list for the camera'],
  ['bad camera time', { camera: [{ ...rect, t: -1 }] }, 'time for the camera'],
  ['sample between frames', { tracks: [{ ...sign, samples: [{ t: 8, gone: true }] }] }, 'to a listed frame'],
  ['gone camera', { camera: [{ t: 0, gone: true }] }, 'only expect positions'],
  ['covered camera', { camera: [{ ...rect, covered: 1 }] }, 'only expect positions'],
  ['missing coordinate', { camera: [{ ...rect, y: null }] }, 'finite rectangle'],
  ['zero width', { camera: [{ ...rect, width: 0 }] }, 'positive width'],
  ['bad track list', { tracks: false }, 'list of tracks'],
  ['too many tracks', { tracks: Array(65).fill(sign) }, '64 tracks'],
  ['unnamed track', { tracks: [{ ...sign, name: ' ' }] }, 'track name'],
  ['long name', { tracks: [{ ...sign, name: 'x'.repeat(61) }] }, '60 characters'],
  ['duplicate names', { tracks: [sign, { ...sign, space: 'screen' }] }, 'two tracks named sign'],
  ['unknown space', { tracks: [{ ...sign, space: 'window' }] }, 'world or screen'],
  ['non-boolean trail', { tracks: [{ ...sign, trail: 1 }] }, 'boolean trail'],
  ['missing samples', { tracks: [{ ...sign, samples: undefined }] }, 'sample list for sign'],
  ['missing sample time', { tracks: [{ ...sign, samples: [null] }] }, 'time for sign'],
  ['false gone', { tracks: [{ ...sign, samples: [{ t: 0, gone: false }] }] }, 'gone set to true'],
  ['gone with geometry', { tracks: [{ ...sign, samples: [{ ...rect, gone: true }] }] }, 'only a time'],
  ['negative height', { tracks: [{ ...sign, samples: [{ ...rect, height: -1 }] }] }, 'height for sign'],
  ['invalid cover', { tracks: [{ ...sign, samples: [{ ...rect, covered: 1.01 }] }] }, 'covered share'],
];

describe.each([1, 2])('version %i reported fields', version => {
  function read(fields: object) {
    const original = makeCapture();
    if (version === 1) return parseCapture(JSON.stringify({ ...original, ...fields }));
    return parseCapture(JSON.stringify({ ...original, version, frames: original.frames.map(({ t }) => ({ t })),
      video: { file: 'video.webm', mimeType: 'video/webm', codeRows: 8, codeBits: 20 }, ...fields }), true);
  }
  it.each(cases)('refuses %s', (_, fields, reason) => {
    const result = read(fields);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain(reason);
      expect(result.message).toMatch(/^I .*\. Record the capture again\.$/);
    }
  });
  it('limits total samples across the camera and all tracks', () => {
    const result = read({ camera: [rect], tracks: [{ ...sign, samples: Array(200_000).fill({ t: 0, gone: true }) }] });
    expect(!result.ok && result.message).toMatch(/200,000/);
  });
  it('sorts camera and track samples, including stable ties and gone', () => {
    const later = { ...rect, t: 250 }, gone = { t: 250, gone: true };
    const world = { unit: 'tiles', yUp: true };
    const tracks = [{ ...sign, space: 'screen', trail: true, samples: [later, gone, { ...rect, x: -2, covered: .6 }] }];
    const result = read({ world, camera: [later, rect], tracks });
    expect(result.ok && result.capture).toMatchObject({ world, camera: [rect, later], tracks: [
      { ...tracks[0], samples: [tracks[0].samples[2], later, gone] },
    ] });
  });
  it('leaves legacy files free of report fields', () => {
    const result = read({});
    expect(result.ok).toBe(true);
    if (result.ok) for (const field of ['world', 'camera', 'tracks']) expect(result.capture).not.toHaveProperty(field);
  });
  it('preserves both explicit zero and missing cover on import', () => {
    const samples = [rect, { ...rect, t: 250, covered: 0 }, { ...rect, t: 500 }];
    const result = read({ tracks: [{ ...sign, samples }] });
    expect(result.ok && result.capture.tracks?.[0].samples).toStrictEqual(samples);
  });
});
