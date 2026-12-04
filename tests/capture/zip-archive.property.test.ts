import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { captureZip, crc32, type VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import {
  bytesEqual, describeCase, describeWrittenOffset, expectRefusedOrOriginal, isRefusalSentence, manifestArb, open, seedReporter,
  sentenceCount, writeCase, writerCaseArb,
} from './zip-cases';
import { StreamingBlob } from './zip-writer';

// Node's own CRC-32 from node:zlib (Node 24). Imported through Vitest because the project has no Node type definitions.
const { crc32: zlibCrc32 } = await vi.importActual<{ crc32(data: Uint8Array, value?: number): number }>('node:zlib');

/**
 * Feature: recorder-checks, Properties 3 to 6: the zip the recorder writes is a zip.
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
 *
 * P3 to P5 use only stored entries, as the recorder writes them, read through jsdom's Blob. P6 also runs over
 * archives from the Test_Zip_Writer (tests/capture/zip-writer.ts), deflated ones among them, read through
 * node:buffer's Blob. Nothing here exercises ZIP64 or a real file system.
 *
 * Corrected after review-1 (evidence/kiro-features-20261204/recorder-checks/review-1.md): the strict P6 test
 * ("every one-byte directory change is refused") is removed. Its wording came from the brief and was wrong: a change
 * to a field the reader does not use, such as "version made by" or the DOS date, leaves the content exactly right,
 * and refusing such directories made the reader refuse archives other zip tools write. P6 is now the former
 * "refused or harmless" test, with "harmless" made exact (the original manifest and the original video bytes),
 * over archives from captureZip and from the Test_Zip_Writer.
 */

// ---------- generators ----------

/** Video bytes and the cut points that split them into ordered chunks (empty chunks allowed). */
const videoArb = fc.uint8Array({ maxLength: 4096 }).chain(bytes =>
  fc.array(fc.integer({ min: 0, max: bytes.length }), { maxLength: 8 })
    .map(cuts => ({ bytes, cuts: [...cuts].sort((a, b) => a - b) })));

interface Case { manifest: Manifest; bytes: Uint8Array<ArrayBuffer>; cuts: number[] }
const caseArb: fc.Arbitrary<Case> = fc.record({ manifest: manifestArb, video: videoArb })
  .map(({ manifest, video }) => ({ manifest, bytes: video.bytes as Uint8Array<ArrayBuffer>, cuts: video.cuts }));

function chunksOf({ bytes, cuts }: Case): Blob[] {
  const edges = [0, ...cuts, bytes.length];
  return edges.slice(1).map((end, i) => new Blob([bytes.slice(edges[i], end)]));
}

const utf8Length = (s: string) => new TextEncoder().encode(s).length;
/** Byte length of the central directory plus end record, and of the whole archive, as the stored-zip layout fixes them. */
function layout({ manifest, bytes }: Case) {
  const names = [utf8Length('capture.json'), utf8Length(manifest.video.file)];
  const directory = 46 * 2 + names[0] + names[1] + 22;
  const total = 30 + names[0] + utf8Length(JSON.stringify(manifest)) + 30 + names[1] + bytes.length + directory;
  return { directory, total };
}
/** A case with a uniformly drawn cut length below the full archive length. */
const truncationArb = caseArb.chain(c => fc.tuple(fc.constant(c), fc.integer({ min: 0, max: layout(c).total - 1 })));
/** A case with a uniformly drawn byte of the directory region and a non-zero XOR mask. */
const flipArb = caseArb.chain(c =>
  fc.tuple(fc.constant(c), fc.integer({ min: 0, max: layout(c).directory - 1 }), fc.integer({ min: 1, max: 255 })));

/**
 * A Test_Zip_Writer case with a byte drawn uniformly from its central directory and end record (archive comment
 * included) and a non-zero XOR mask. The byte is drawn as a fraction of the region, which the writer fixes only once
 * the case is written.
 */
const writerFlipArb = fc.tuple(writerCaseArb, fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), fc.integer({ min: 1, max: 255 }));

async function archive(c: Case): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await captureZip(c.manifest, chunksOf(c))).arrayBuffer());
}

// ---------- helpers ----------

interface StoredEntry { name: string; crc: number; localCrc: number; offset: number; size: number; data: Uint8Array }

/** Reads the end record and central directory independently of readFile.ts; returns each entry's stored CRC, offset and bytes. */
function storedZipBytes(zip: Uint8Array): { entries: StoredEntry[]; directoryStart: number } {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  if (v.getUint32(end, true) !== 0x06054b50) throw new Error('no end-of-directory record at the tail');
  const count = v.getUint16(end + 10, true), directoryStart = v.getUint32(end + 16, true);
  const entries: StoredEntry[] = [];
  let at = directoryStart;
  for (let i = 0; i < count; i++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error(`no central header at ${at}`);
    const crc = v.getUint32(at + 16, true), size = v.getUint32(at + 24, true), offset = v.getUint32(at + 42, true);
    const nameLength = v.getUint16(at + 28, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    const localCrc = v.getUint32(offset + 14, true);
    const start = offset + 30 + v.getUint16(offset + 26, true) + v.getUint16(offset + 28, true);
    entries.push({ name, crc, localCrc, offset, size, data: zip.subarray(start, start + size) });
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return { entries, directoryStart };
}

const CENTRAL_FIELDS: [number, string][] = [
  [0, 'signature'], [4, 'version made by'], [6, 'version needed'], [8, 'flags'], [10, 'method'],
  [12, 'DOS time'], [14, 'DOS date'], [16, 'CRC-32'], [20, 'compressed size'], [24, 'size'],
  [28, 'name length'], [30, 'extra length'], [32, 'comment length'], [34, 'disk number'],
  [36, 'internal attributes'], [38, 'external attributes'], [42, 'local header offset'],
];
const END_FIELDS: [number, string][] = [
  [0, 'signature'], [4, 'disk number'], [6, 'directory disk'], [8, 'entries on disk'], [10, 'entries total'],
  [12, 'directory size'], [16, 'directory offset'], [20, 'comment length'],
];
const fieldName = (fields: [number, string][], rel: number) => fields.filter(([o]) => o <= rel).at(-1)![1];

/** Names the directory field a byte offset falls in, for failure messages. */
function describeOffset(zip: Uint8Array, offset: number): string {
  const end = zip.byteLength - 22;
  if (offset >= end) return `end-of-directory ${fieldName(END_FIELDS, offset - end)} (byte ${offset - end} of 22)`;
  const { entries, directoryStart } = storedZipBytes(zip);
  let at = directoryStart;
  for (const e of entries) {
    const nameLength = new TextEncoder().encode(e.name).length;
    if (offset < at + 46) return `central header of ${e.name}: ${fieldName(CENTRAL_FIELDS, offset - at)} (byte ${offset - at})`;
    if (offset < at + 46 + nameLength) return `central header of ${e.name}: filename byte ${offset - at - 46}`;
    at += 46 + nameLength;
  }
  return `directory byte ${offset}`;
}

// ---------- properties ----------

describe('recorder-checks: the zip is a zip', () => {
  // Feature: recorder-checks, Property 3: the archive round-trips (manifest deep-equal, bytes equal)
  it('Property 3: readCaptureFile(captureZip(manifest, chunks)) returns the manifest and the concatenated bytes', async () => {
    await fc.assert(
      fc.asyncProperty(caseArb, async c => {
        const opened = await open(await captureZip(c.manifest, chunksOf(c)));
        if (opened.threw) throw new Error(`readCaptureFile threw: ${String(opened.error)}`);
        const { result } = opened;
        if (c.bytes.length === 0) {
          // The reader declines an archive whose video entry is empty ("I find no recorded video.* in this zip.").
          expect(!result.ok && isRefusalSentence(result.message), `empty video: ${JSON.stringify(result)}`).toBe(true);
          return;
        }
        if (!result.ok) throw new Error(`refused a valid archive: ${result.message}`);
        if (result.capture.version !== 2) throw new Error('opened as version 1');
        const { blob, ...manifest } = result.capture;
        expect(manifest).toEqual(c.manifest);
        expect(bytesEqual(new Uint8Array(await blob.arrayBuffer()), c.bytes)).toBe(true);
        expect(blob.type).toBe(c.manifest.video.mimeType);
      }),
      { numRuns: 150, reporter: seedReporter('Property 3') },
    );
  }, 60_000);

  // Feature: recorder-checks, Property 4: the stored CRC-32 is Node's CRC-32 (each entry equals zlib.crc32; incremental split composes)
  it("Property 4: every stored CRC-32 equals node:zlib's, and the recorder's crc32 composes across any split", async () => {
    await fc.assert(
      fc.asyncProperty(caseArb, fc.nat(), async (c, splitSeed) => {
        const zip = await archive(c);
        const { entries } = storedZipBytes(zip);
        expect(entries.map(e => e.name)).toEqual(['capture.json', c.manifest.video.file]);
        const expected = [new TextEncoder().encode(JSON.stringify(c.manifest)), c.bytes];
        entries.forEach((e, i) => {
          expect(bytesEqual(e.data, expected[i]), `${e.name} bytes`).toBe(true);
          expect(e.crc, `${e.name} central CRC`).toBe(zlibCrc32(e.data));
          expect(e.localCrc, `${e.name} local CRC`).toBe(e.crc);
        });
        const whole = c.bytes, split = whole.length ? splitSeed % (whole.length + 1) : 0;
        const head = whole.subarray(0, split), rest = whole.subarray(split);
        expect(crc32(rest, crc32(head))).toBe(zlibCrc32(whole));
        expect(crc32(whole)).toBe(zlibCrc32(rest, zlibCrc32(head)));
      }),
      { numRuns: 150, reporter: seedReporter('Property 4') },
    );
  }, 60_000);

  // Feature: recorder-checks, Property 5: truncation is refused in a sentence and never throws (any cut length < full)
  it('Property 5: any truncation is refused in a sentence and never throws', async () => {
    await fc.assert(
      fc.asyncProperty(truncationArb, async ([c, cut]) => {
        const zip = await archive(c);
        expect(zip.length).toBe(layout(c).total);
        const opened = await open(new Blob([zip.slice(0, cut)]));
        if (opened.threw) throw new Error(`cut at ${cut} of ${zip.length}: readCaptureFile threw ${String(opened.error)}`);
        const { result } = opened;
        if (result.ok) throw new Error(`cut at ${cut} of ${zip.length}: accepted`);
        if (!isRefusalSentence(result.message))
          throw new Error(`cut at ${cut} of ${zip.length}: not a refusal sentence (${sentenceCount(result.message)} sentences): ${result.message}`);
      }),
      { numRuns: 150, reporter: seedReporter('Property 5') },
    );
  }, 60_000);

  // Feature: recorder-checks, Property 6: a one-byte directory change is refused in a sentence or gives back the original content, never a throw
  // Restated after review-1 (evidence/kiro-features-20261204/recorder-checks/review-1.md): "original content" is the
  // written manifest, deep-equal, and the written video bytes, equal. Runs 200 per writer.
  it('Property 6: a one-byte directory change is refused in a sentence or gives back the original content, never a throw', async () => {
    // Archives from captureZip (stored, as the recorder writes them).
    await fc.assert(
      fc.asyncProperty(flipArb, async ([c, index, mask]) => {
        const zip = await archive(c);
        const { directoryStart } = storedZipBytes(zip);
        expect(zip.length - directoryStart).toBe(layout(c).directory);
        const offset = directoryStart + index;
        const altered = zip.slice();
        altered[offset] ^= mask;
        const where = `captureZip, ${describeOffset(zip, offset)}, 0x${zip[offset].toString(16)} -> 0x${altered[offset].toString(16)}`;
        await expectRefusedOrOriginal(await open(new Blob([altered])), c.manifest, c.bytes, where);
      }),
      { numRuns: 200, reporter: seedReporter('Property 6 (captureZip)') },
    );
    // Archives from the Test_Zip_Writer, written as other zip tools write them.
    await fc.assert(
      fc.asyncProperty(writerFlipArb, async ([c, fraction, mask]) => {
        const zip = writeCase(c);
        const offset = zip.directoryStart + Math.floor(fraction * (zip.bytes.length - zip.directoryStart));
        const altered = zip.bytes.slice();
        altered[offset] ^= mask;
        const where = `Test_Zip_Writer [${describeCase(c)}], ${describeWrittenOffset(zip, offset)}, ` +
          `0x${zip.bytes[offset].toString(16)} -> 0x${altered[offset].toString(16)}`;
        await expectRefusedOrOriginal(await open(new StreamingBlob([altered])), c.manifest, c.bytes, where);
      }),
      { numRuns: 200, reporter: seedReporter('Property 6 (Test_Zip_Writer)') },
    );
  }, 120_000);
});
