import { describe, expect, it } from 'vitest';
import type { VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { expectRefusedOrOriginal, isRefusalSentence, open } from './zip-cases';
import { StreamingBlob, writeZip } from './zip-writer';

/**
 * Feature: recorder-checks, regressions for Property 27: changed entry data is refused or gives back the original
 * content, never a throw.
 * **Validates: Requirements 9.7**
 *
 * Shrunk case from tests/capture/zip-interop.property.test.ts (seed -1644127083): capture.json stored, video.webm one
 * byte deflated (3 bytes of deflate data), deflated data byte 0 of 3 changed 0x63 -> 0x62. That clears BFINAL, so the
 * raw deflate stream never ends and DecompressionStream rejects with an ordinary TypeError. readCaptureFile returned
 * the catch-all "The browser would not hand me that file (). Choose it again.", which is not a refusal sentence and
 * blames the browser for a damaged file. The capture.json case changes the same byte of a deflated manifest, so the
 * manifest's inflate path is held to the same rule. The third case checks the other side: a read error of the file
 * itself during inflation still gets the browser sentence, so the fix does not swallow unrelated errors.
 */

const manifest: Manifest = {
  format: 'poltergeist-capture', version: 2, game: 'ledge-hop', build: 'b', startedAt: '2026-12-04T10:00:00Z',
  size: { width: 480, height: 270 }, fps: 30,
  video: { file: 'video.webm', mimeType: 'video/webm;codecs=vp9', codeBits: 20, codeRows: 8 },
  frames: [{ t: 1432 }, { t: 1472 }, { t: 1512 }], inputs: [], marks: [{ t: 800, label: 'takeoff' }],
};
const json = new TextEncoder().encode(JSON.stringify(manifest));
const video = Uint8Array.of(0x00); // deflateRawSync gives 63 00 00

async function openWithDataByteChanged(jsonMethod: 0 | 8, role: 'capture.json' | 'video.webm', index: number, from: number, to: number) {
  const zip = writeZip([
    { name: 'capture.json', data: json, method: jsonMethod },
    { name: 'video.webm', data: video, method: 8 },
  ]);
  const e = zip.entries.find(x => x.name === role)!;
  const at = e.dataStart + index;
  if (zip.bytes[at] !== from) throw new Error(`${role} data byte ${index} is 0x${zip.bytes[at].toString(16)}, not 0x${from.toString(16)}`);
  const altered = zip.bytes.slice();
  altered[at] = to;
  const where = `${role} data byte ${index} of ${e.dataEnd - e.dataStart} (method ${e.method}), 0x${from.toString(16)} -> 0x${to.toString(16)}`;
  return { opened: await open(new StreamingBlob([altered])), where };
}

async function expectRefusal(jsonMethod: 0 | 8, role: 'capture.json' | 'video.webm', index: number, from: number, to: number) {
  const { opened, where } = await openWithDataByteChanged(jsonMethod, role, index, from, to);
  await expectRefusedOrOriginal(opened, manifest, video, where);
  // A stream that never ends cannot inflate to the original content, so this must be a refusal, not an acceptance.
  if (opened.threw || opened.result.ok || !isRefusalSentence(opened.result.message))
    throw new Error(`${where}: expected a refusal sentence, got ${JSON.stringify(opened.threw ? String(opened.error) : opened.result)}`);
}

describe('recorder-checks regressions: changed entry data that will not inflate is refused in a sentence', () => {
  it('refuses a deflated 1-byte video.webm whose deflate data byte 0 of 3 changed 0x63 -> 0x62 (seed -1644127083, the shrunk case)', async () => {
    await expectRefusal(0, 'video.webm', 0, 0x63, 0x62);
  });

  it('refuses a deflated capture.json whose deflate data byte 0 lost its BFINAL bit', async () => {
    const first = writeZip([{ name: 'capture.json', data: json, method: 8 }]);
    const b = first.bytes[first.entries[0].dataStart];
    if (!(b & 1)) throw new Error(`capture.json deflate data byte 0 is 0x${b.toString(16)}: not a single final block`);
    await expectRefusal(8, 'capture.json', 0, b, b & ~1);
  });

  it('keeps the browser sentence when the file itself cannot be read while a deflated entry inflates', async () => {
    const zip = writeZip([
      { name: 'capture.json', data: json, method: 0 },
      { name: 'video.webm', data: video, method: 8 },
    ]);
    // Every slice reads normally through arrayBuffer(), but its stream() fails as a file the browser lost access to.
    const failingSlices = (blob: Blob): Blob => ({
      size: blob.size,
      type: blob.type,
      arrayBuffer: () => blob.arrayBuffer(),
      text: () => blob.text(),
      slice: (start?: number, end?: number, type?: string) => failingSlices(blob.slice(start, end, type)),
      stream: () => new ReadableStream({ pull: c => c.error(new Error('NotReadableError: the file could not be read')) }),
    }) as unknown as Blob;
    const opened = await open(failingSlices(new StreamingBlob([zip.bytes])));
    if (opened.threw || opened.result.ok) throw new Error(JSON.stringify(opened.threw ? String(opened.error) : opened.result));
    expect(opened.result.message).toBe('The browser would not hand me that file (NotReadableError: the file could not be read). Choose it again.');
  });
});
