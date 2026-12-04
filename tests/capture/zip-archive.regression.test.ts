import { describe, expect, it } from 'vitest';
import { captureZip, type VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { readCaptureFile } from '../../src/capture/readFile';

/**
 * Feature: recorder-checks, regressions for Property 6: a one-byte directory change is refused in a sentence or gives
 * back the original content, and never throws out of readCaptureFile.
 * **Validates: Requirements 2.4**
 *
 * Shrunk case from tests/capture/zip-archive.property.test.ts (seeds 1230680851, path 6:1246:1, and -365713366,
 * path 9:1644:1): byte 4 of the capture.json central header ("version made by") 0x14 -> 0x15 was accepted.
 * The central CRC-32 and DOS date cases were found by reading readZip, which compared neither with anything.
 *
 * Corrected after review-1 (evidence/kiro-features-20261204/recorder-checks/review-1.md, section 1): the first
 * version of these tests expected the "version made by" and DOS date changes to be refused, as the brief's "flipping
 * any one byte of the directory is refused" asked. Other zip tools write any "version made by" and any date, so both
 * changes are legitimate and must give back the original content: neither field is content, and the central date is
 * no longer compared with the local one. The central CRC-32 and video-bytes cases stay refusals, because there the
 * bytes the reader would return no longer match the checksum.
 */

const manifest: Manifest = {
  format: 'poltergeist-capture', version: 2, game: 'ledge-hop', build: 'b', startedAt: '2026-12-04T10:00:00Z',
  size: { width: 480, height: 270 }, fps: 30,
  video: { file: 'video.webm', mimeType: 'video/webm;codecs=vp9', codeBits: 20, codeRows: 8 },
  frames: [{ t: 1432 }, { t: 1472 }, { t: 1512 }], inputs: [], marks: [{ t: 800, label: 'takeoff' }],
};

async function archive(): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await captureZip(manifest, [new Blob(['first']), new Blob([' second'])])).arrayBuffer());
}
/** Offset of the capture.json central header (the first one), read from the end record. */
const directoryStart = (zip: Uint8Array) => new DataView(zip.buffer).getUint32(zip.byteLength - 6, true);

async function openFlipped(zip: Uint8Array<ArrayBuffer>, offset: number, mask: number) {
  const altered = zip.slice();
  altered[offset] ^= mask;
  return readCaptureFile(new Blob([altered]));
}
function expectRefusal(result: Awaited<ReturnType<typeof readCaptureFile>>) {
  if (result.ok) throw new Error('accepted, not refused');
  expect(result.message).toMatch(/^I .*\. Choose a \.poltergeist\.zip saved by the recorder\.$/);
}
async function expectOriginal(result: Awaited<ReturnType<typeof readCaptureFile>>) {
  if (!result.ok || result.capture.version !== 2) throw new Error(JSON.stringify(result));
  const { blob, ...read } = result.capture;
  expect(read).toEqual(manifest);
  expect(await blob.text()).toBe('first second');
}

describe('recorder-checks regressions: a one-byte directory change is refused or gives back the original content', () => {
  it('opens the unaltered archive (control)', async () => {
    await expectOriginal(await readCaptureFile(new Blob([await archive()])));
  });

  it('gives back the original content after capture.json "version made by" 0x14 -> 0x15 (central header byte 4, the shrunk case)', async () => {
    const zip = await archive(), at = directoryStart(zip) + 4;
    expect(zip[at]).toBe(0x14);
    await expectOriginal(await openFlipped(zip, at, 0x01));
  });

  it('refuses a changed central CRC-32 of capture.json (central header byte 16)', async () => {
    const zip = await archive();
    expectRefusal(await openFlipped(zip, directoryStart(zip) + 16, 0x01));
  });

  it('gives back the original content after a changed central DOS date of capture.json (central header byte 14)', async () => {
    const zip = await archive(), at = directoryStart(zip) + 14;
    expect(zip[at]).toBe(33);
    await expectOriginal(await openFlipped(zip, at, 0x01));
  });

  it('refuses video bytes that no longer match the stored CRC-32', async () => {
    const zip = await archive();
    // The last video byte sits just before the directory.
    expectRefusal(await openFlipped(zip, directoryStart(zip) - 1, 0x01));
  });
});
