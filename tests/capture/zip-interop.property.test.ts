import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import {
  describeCase, entryFor, expectOriginal, expectRefusedOrOriginal, open, seedReporter, writeCase, writerCaseArb,
} from './zip-cases';
import { StreamingBlob, writeZip } from './zip-writer';

/**
 * Feature: recorder-checks, Properties 25 to 27 and examples E1 to E3: the capture reader accepts what other zip
 * tools write, without returning changed content.
 * **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7**
 *
 * Added after review-1 (evidence/kiro-features-20261204/recorder-checks/review-1.md). Archives come from the
 * Test_Zip_Writer (tests/capture/zip-writer.ts), written as Windows Explorer, macOS Finder, 7-Zip and Python write
 * them, and are wrapped in node:buffer's Blob because jsdom's Blob has no stream() for the deflate path.
 * DecompressionStream is defined in this Vitest jsdom environment (Node's global stays visible; the existing example
 * "reads a re-zipped archive using raw deflate" in tests/replay/capture-video.test.ts relies on it), so the file keeps
 * the default environment.
 *
 * What this cannot show: archives from the real tools (only archives written as they write them), deflate streams
 * from encoders other than Node's zlib, and changes longer than one byte, which CRC-32 can miss.
 */

const ZIP64_MESSAGE = 'I cannot open ZIP64 captures. Choose a .poltergeist.zip saved by the recorder.';

// ---------- generators ----------

type Role = 0 | 1;
const role = fc.constantFrom<Role>(0, 1);

/** Where a ZIP64 marker goes, on capture.json (0) or the video entry (1), or on the end record. */
type Placement =
  | { kind: 'local extra'; role: Role; at: number }
  | { kind: 'central extra'; role: Role; at: number }
  | { kind: 'central field'; role: Role; field: 20 | 24 | 42 }
  | { kind: 'local field'; role: Role; field: 18 | 22 }
  | { kind: 'end count' };

const placementArb: fc.Arbitrary<Placement> = fc.oneof(
  fc.record({ kind: fc.constant('local extra' as const), role, at: fc.nat(3) }),
  fc.record({ kind: fc.constant('central extra' as const), role, at: fc.nat(3) }),
  fc.record({ kind: fc.constant('central field' as const), role, field: fc.constantFrom(20 as const, 24 as const, 42 as const) }),
  fc.record({ kind: fc.constant('local field' as const), role, field: fc.constantFrom(18 as const, 22 as const) }),
  fc.constant({ kind: 'end count' as const }),
);

/** A ZIP64 extended-information extra field (header ID 0x0001) holding 64-bit size and compressed size. */
const zip64Extra = { id: 0x0001, data: new Uint8Array(16) };

// ---------- examples ----------

const manifest: Manifest = {
  format: 'poltergeist-capture', version: 2, game: 'ledge-hop', build: 'b', startedAt: '2026-12-04T10:00:00Z',
  size: { width: 480, height: 270 }, fps: 30,
  video: { file: 'video.webm', mimeType: 'video/webm;codecs=vp9', codeBits: 20, codeRows: 8 },
  frames: [{ t: 1432 }, { t: 1472 }, { t: 1512 }], inputs: [], marks: [{ t: 800, label: 'takeoff' }],
};
const json = new TextEncoder().encode(JSON.stringify(manifest));
const video = new TextEncoder().encode('first second');

describe('recorder-checks: archives other zip tools write', () => {
  // Feature: recorder-checks, Property 25: archives written as other zip tools write them give back the original content
  it('Property 25: archives written as other zip tools write them give back the original content', async () => {
    await fc.assert(
      fc.asyncProperty(writerCaseArb, async c => {
        const zip = writeCase(c);
        await expectOriginal(await open(new StreamingBlob([zip.bytes])), c.manifest, c.bytes, `Test_Zip_Writer [${describeCase(c)}]`);
      }),
      { numRuns: 200, reporter: seedReporter('Property 25') },
    );
  }, 120_000);

  // Feature: recorder-checks, Property 26: ZIP64 stays refused
  it('Property 26: a ZIP64 marker on a returned entry or the end record is refused with the ZIP64 sentence, never a throw', async () => {
    await fc.assert(
      fc.asyncProperty(writerCaseArb, placementArb, async (c, p) => {
        let zip;
        if (p.kind === 'local extra' || p.kind === 'central extra') {
          const key = p.kind === 'local extra' ? 'localExtra' : 'centralExtra';
          const extras = [...c.styles[p.role][key]];
          extras.splice(Math.min(p.at, extras.length), 0, zip64Extra);
          zip = writeCase(c, { [p.role]: { [key]: extras } });
        } else {
          zip = writeCase(c);
          const v = new DataView(zip.bytes.buffer);
          if (p.kind === 'end count') {
            v.setUint16(zip.endOffset + 8, 0xffff, true);
            v.setUint16(zip.endOffset + 10, 0xffff, true);
          } else if (p.kind === 'central field') {
            v.setUint32(entryFor(zip, c, p.role).centralOffset + p.field, 0xffffffff, true);
          } else {
            v.setUint32(entryFor(zip, c, p.role).localOffset + p.field, 0xffffffff, true);
          }
        }
        const where = `Test_Zip_Writer [${describeCase(c)}], ZIP64 ${JSON.stringify(p)}`;
        const opened = await open(new StreamingBlob([zip.bytes]));
        if (opened.threw) throw new Error(`${where}: readCaptureFile threw ${String(opened.error)}`);
        if (opened.result.ok) throw new Error(`${where}: accepted`);
        expect(opened.result.message, where).toBe(ZIP64_MESSAGE);
      }),
      { numRuns: 150, reporter: seedReporter('Property 26') },
    );
  }, 120_000);

  // Feature: recorder-checks, Property 27: changed entry data is refused or gives back the original content, never a throw
  it('Property 27: a changed byte of capture.json or video data is refused in a sentence or gives back the original content, never a throw', async () => {
    await fc.assert(
      fc.asyncProperty(
        writerCaseArb, role, fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), fc.integer({ min: 1, max: 255 }),
        async (c, r, fraction, mask) => {
          const zip = writeCase(c);
          const e = entryFor(zip, c, r);
          const offset = e.dataStart + Math.floor(fraction * (e.dataEnd - e.dataStart));
          const altered = zip.bytes.slice();
          altered[offset] ^= mask;
          const where = `Test_Zip_Writer [${describeCase(c)}], ${e.name} data byte ${offset - e.dataStart} of ` +
            `${e.dataEnd - e.dataStart} (method ${e.method}), 0x${zip.bytes[offset].toString(16)} -> 0x${altered[offset].toString(16)}`;
          await expectRefusedOrOriginal(await open(new StreamingBlob([altered])), c.manifest, c.bytes, where);
        },
      ),
      { numRuns: 200, reporter: seedReporter('Property 27') },
    );
  }, 120_000);

  // Feature: recorder-checks, Example E1: stored, with attributes, a different "version made by" per entry and a file comment
  it('E1: a stored archive with attributes, a different "version made by" per entry and a file comment gives back the original content', async () => {
    const zip = writeZip([
      { name: 'capture.json', data: json, method: 0, madeBy: 0x031e, internal: 1, external: 0x81a40000 },
      { name: 'video.webm', data: video, method: 0, madeBy: 0x0014, external: 0x20 },
    ], { comment: new TextEncoder().encode('re-zipped') });
    await expectOriginal(await open(new StreamingBlob([zip.bytes])), manifest, video, 'E1');
  });

  // Feature: recorder-checks, Example E2: deflated
  it('E2: an archive whose capture.json and video are both deflated gives back the original content', async () => {
    expect(typeof DecompressionStream).toBe('function');
    const zip = writeZip([
      { name: 'capture.json', data: json, method: 8 },
      { name: 'video.webm', data: video, method: 8 },
    ]);
    await expectOriginal(await open(new StreamingBlob([zip.bytes])), manifest, video, 'E2');
  });

  // Feature: recorder-checks, Example E3: deflated with Data_Descriptors
  it('E3: a deflated archive written with general purpose bit 3 and Data_Descriptors gives back the original content', async () => {
    const zip = writeZip([
      { name: 'capture.json', data: json, method: 8, dataDescriptor: 'unsigned' },
      { name: 'video.webm', data: video, method: 8, dataDescriptor: 'signed' },
    ]);
    await expectOriginal(await open(new StreamingBlob([zip.bytes])), manifest, video, 'E3');
  });
});
