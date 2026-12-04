import fc from 'fast-check';
import { expect } from 'vitest';
import type { VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { readCaptureFile } from '../../src/capture/readFile';
import { type ExtraField, FLAG_DEFLATE_OPTION_1, FLAG_DEFLATE_OPTION_2, FLAG_UTF8, type WriterEntry, type WrittenZip, writeZip } from './zip-writer';

/**
 * Shared generators and checks for the recorder-checks zip properties (P3 to P6 in zip-archive.property.test.ts,
 * P25 to P27 in zip-interop.property.test.ts). Test code only; not collected by Vitest.
 */

// ---------- the manifest ----------

const text = fc.string({ unit: 'grapheme', minLength: 1, maxLength: 24 }).filter(s => s.trim() !== '');
const quarter = (min: number, max: number) => fc.integer({ min: min * 4, max: max * 4 }).map(n => n / 4);
const sortedTimes = (min: number, max: number) =>
  fc.array(quarter(0, 100_000), { minLength: min, maxLength: max }).map(ts => [...ts].sort((a, b) => a - b));
const rect = fc.record({ x: quarter(-5000, 5000), y: quarter(-5000, 5000), width: quarter(0.25, 2000), height: quarter(0.25, 2000) });

/** Any version-2 manifest `parseCapture` accepts and returns unchanged (lists already in time order). */
export const manifestArb: fc.Arbitrary<Manifest> = sortedTimes(1, 20).chain(frameTimes => {
  const frameTime = fc.constantFrom(...frameTimes);
  const timedRects = fc.array(fc.tuple(frameTime, rect), { maxLength: 6 })
    .map(xs => xs.sort((a, b) => a[0] - b[0]).map(([t, r]) => ({ t, ...r })));
  const trackSample = fc.oneof(
    fc.tuple(frameTime, rect, fc.option(fc.integer({ min: 0, max: 100 }).map(n => n / 100), { nil: undefined }))
      .map(([t, r, covered]) => ({ t, ...r, ...(covered !== undefined && { covered }) })),
    frameTime.map(t => ({ t, gone: true as const })),
  );
  const track = fc.record(
    {
      name: fc.string({ minLength: 1, maxLength: 60 }).filter(s => s.trim() !== ''),
      space: fc.constantFrom('world' as const, 'screen' as const),
      trail: fc.boolean(),
      samples: fc.array(trackSample, { maxLength: 6 }).map(xs => xs.sort((a, b) => a.t - b.t)),
    },
    { requiredKeys: ['name', 'space', 'samples'] },
  );
  const input = fc.record(
    {
      t: quarter(0, 100_000),
      kind: fc.constantFrom('pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup'),
      x: fc.integer({ min: 0, max: 100 }).map(n => n / 100),
      y: fc.integer({ min: 0, max: 100 }).map(n => n / 100),
      key: fc.string({ maxLength: 4 }),
    },
    { requiredKeys: ['t', 'kind'] },
  );
  const video = fc.constantFrom(
    { file: 'video.webm' as const, mimeType: 'video/webm' },
    { file: 'video.webm' as const, mimeType: 'video/webm;codecs=vp9' },
    { file: 'video.mp4' as const, mimeType: 'video/mp4' },
  );
  return fc.record(
    {
      format: fc.constant('poltergeist-capture' as const),
      version: fc.constant(2 as const),
      game: text,
      build: text,
      startedAt: fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T23:59:59Z'), noInvalidDate: true })
        .map(d => d.toISOString()),
      size: fc.record({ width: fc.integer({ min: 80, max: 960 }).map(n => n * 2), height: fc.integer({ min: 1, max: 540 }).map(n => n * 2) }),
      fps: fc.integer({ min: 1, max: 60 }),
      frames: fc.constant(frameTimes.map(t => ({ t }))),
      video: video.map(v => ({ ...v, codeRows: 8 as const, codeBits: 20 as const })),
      inputs: fc.array(input, { maxLength: 6 }).map(xs => xs.sort((a, b) => a.t - b.t)),
      marks: fc.array(fc.record({ t: quarter(0, 100_000), label: text }), { maxLength: 4 }).map(xs => xs.sort((a, b) => a.t - b.t)),
      world: fc.record({ unit: text, yUp: fc.boolean() }),
      camera: timedRects,
      tracks: fc.uniqueArray(track, { maxLength: 4, selector: t => t.name }),
    },
    { requiredKeys: ['format', 'version', 'game', 'build', 'startedAt', 'size', 'fps', 'frames', 'video', 'inputs', 'marks'] },
  );
});

// ---------- archives as other zip tools write them ----------

/** How one entry is written: everything a re-zipping tool may choose, except ZIP64 and encryption. */
export interface EntryStyle {
  method: 0 | 8;
  dataDescriptor: false | 'signed' | 'unsigned';
  madeBy: number;
  versionNeeded: number;
  flags: number;
  dosTime: number;
  dosDate: number;
  internal: number;
  external: number;
  comment: Uint8Array;
  localExtra: ExtraField[];
  centralExtra: ExtraField[];
}

const extraFieldArb: fc.Arbitrary<ExtraField> = fc.record({
  id: fc.integer({ min: 0, max: 0xffff }).filter(id => id !== 0x0001),
  data: fc.uint8Array({ maxLength: 32 }),
});
const u16 = fc.integer({ min: 0, max: 0xffff });

export const entryStyleArb: fc.Arbitrary<EntryStyle> = fc.record({
  method: fc.constantFrom(0 as const, 8 as const),
  dataDescriptor: fc.constantFrom(false as const, 'signed' as const, 'unsigned' as const),
  madeBy: u16,
  versionNeeded: fc.constantFrom(10, 20),
  flags: fc.subarray([FLAG_DEFLATE_OPTION_1, FLAG_DEFLATE_OPTION_2, FLAG_UTF8]).map(bits => bits.reduce((a, b) => a | b, 0)),
  dosTime: u16,
  dosDate: u16,
  internal: u16,
  external: fc.integer({ min: 0, max: 0xffffffff }),
  comment: fc.uint8Array({ maxLength: 64 }),
  localExtra: fc.array(extraFieldArb, { maxLength: 3 }),
  centralExtra: fc.array(extraFieldArb, { maxLength: 3 }),
});

/** Entries a tool adds that the reader must skip: a folder entry and a macOS resource-fork entry. */
export type Unrelated = 'folder' | 'macosx';

export interface WriterCase {
  manifest: Manifest;
  bytes: Uint8Array<ArrayBuffer>;
  /** Styles of capture.json and of the video entry. */
  styles: [EntryStyle, EntryStyle];
  unrelated: { kind: Unrelated; style: EntryStyle; data: Uint8Array }[];
  /** Order of all entries, as indices into [capture.json, video, ...unrelated]. */
  order: number[];
  fileComment: Uint8Array;
}

export const writerCaseArb: fc.Arbitrary<WriterCase> = fc.record({
  manifest: manifestArb,
  bytes: fc.uint8Array({ minLength: 1, maxLength: 4096 }).map(b => b as Uint8Array<ArrayBuffer>),
  styles: fc.tuple(entryStyleArb, entryStyleArb),
  unrelated: fc.uniqueArray(
    fc.oneof(
      fc.record({ kind: fc.constant<Unrelated>('folder'), style: entryStyleArb, data: fc.constant(new Uint8Array(0)) }),
      fc.record({ kind: fc.constant<Unrelated>('macosx'), style: entryStyleArb, data: fc.uint8Array({ minLength: 1, maxLength: 128 }) }),
    ),
    { maxLength: 2, selector: u => u.kind },
  ),
  fileComment: fc.uint8Array({ maxLength: 64 }),
}).chain(c => {
  const all = Array.from({ length: 2 + c.unrelated.length }, (_, i) => i);
  return fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length }).map(order => ({ ...c, order }));
});

const UNRELATED_NAMES: Record<Unrelated, (m: Manifest) => string> = {
  folder: () => 'capture/',
  macosx: m => `__MACOSX/._${m.video.file}`,
};

/** The Test_Zip_Writer entries for a case, in archive order. `overrides` are applied per role before writing. */
export function writerEntries(c: WriterCase, overrides: Partial<Record<number, Partial<WriterEntry>>> = {}): WriterEntry[] {
  const all: WriterEntry[] = [
    { name: 'capture.json', data: new TextEncoder().encode(JSON.stringify(c.manifest)), ...c.styles[0] },
    { name: c.manifest.video.file, data: c.bytes, ...c.styles[1] },
    ...c.unrelated.map(u => ({ name: UNRELATED_NAMES[u.kind](c.manifest), data: u.data, ...u.style })),
  ].map((e, role) => ({ ...e, ...overrides[role] }));
  return c.order.map(i => all[i]);
}

export function writeCase(c: WriterCase, overrides: Partial<Record<number, Partial<WriterEntry>>> = {}): WrittenZip {
  return writeZip(writerEntries(c, overrides), { comment: c.fileComment });
}

/** The written entry for a role: 0 capture.json, 1 the video entry. */
export function entryFor(zip: WrittenZip, c: WriterCase, role: 0 | 1) {
  const name = role === 0 ? 'capture.json' : c.manifest.video.file;
  return zip.entries.find(e => e.name === name)!;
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

/** Names the directory or end-record field a byte offset of a Test_Zip_Writer archive falls in, for failure messages. */
export function describeWrittenOffset(zip: WrittenZip, offset: number): string {
  if (offset >= zip.endOffset + 22) return `archive comment byte ${offset - zip.endOffset - 22}`;
  if (offset >= zip.endOffset) return `end-of-directory ${fieldName(END_FIELDS, offset - zip.endOffset)} (byte ${offset - zip.endOffset})`;
  const e = zip.entries.find(x => offset >= x.centralOffset && offset < x.centralEnd);
  if (!e) return `byte ${offset}`;
  const rel = offset - e.centralOffset;
  return rel < 46 ? `central header of ${e.name}: ${fieldName(CENTRAL_FIELDS, rel)} (byte ${rel})`
    : `central header of ${e.name}: name, extra or comment byte ${rel - 46}`;
}

/** Short description of how a case was written, for failure messages. */
export function describeCase(c: WriterCase): string {
  const s = (st: EntryStyle) => `method ${st.method}, descriptor ${st.dataDescriptor}, made by 0x${st.madeBy.toString(16)}`;
  return `capture.json (${s(c.styles[0])}); ${c.manifest.video.file} (${s(c.styles[1])}); ` +
    `unrelated [${c.unrelated.map(u => u.kind).join(', ')}]; order [${c.order.join(', ')}]; file comment ${c.fileComment.length} bytes`;
}

// ---------- checks ----------

const UNEXPECTED_FALLBACK = 'The browser would not hand me that file';
export const sentenceCount = (m: string) => (m.match(/[.!?](\s|$)/g) ?? []).length;

/**
 * A refusal the reader wrote on purpose: one line of plain text that starts with a capital and ends in a full stop,
 * and is not the catch-all used when an unexpected exception escaped the zip code.
 */
export function isRefusalSentence(message: unknown): message is string {
  return typeof message === 'string' && message.length > 0 && message === message.trim() && !/[\r\n]/.test(message)
    && /^\p{Lu}/u.test(message) && /[.!?]$/.test(message) && !message.startsWith(UNEXPECTED_FALLBACK);
}

/** Calls readCaptureFile and records a throw or a rejected promise instead of letting it escape. */
export async function open(file: Blob) {
  try {
    return { threw: false as const, result: await readCaptureFile(file) };
  } catch (error) {
    return { threw: true as const, error };
  }
}

/** Throws with the property, the seed, the shrink path and the shrunk case when a property fails. */
export function seedReporter(property: string) {
  return <Ts>(details: fc.RunDetails<Ts>): void => {
    if (!details.failed) return;
    const reason = details.errorInstance instanceof Error ? details.errorInstance.message : String(details.errorInstance);
    throw new Error(
      `${property} failed after ${details.numRuns} runs. seed=${details.seed} path=${details.counterexamplePath}\n` +
        `counterexample=${JSON.stringify(details.counterexample, (_, v) => (v instanceof Uint8Array ? `<${v.length} bytes>` : v))}\n${reason}`,
    );
  };
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

type Opened = Awaited<ReturnType<typeof open>>;

/** Original_Content: the manifest deep-equal to the written one and the video bytes equal to the written bytes. */
export async function expectOriginal(opened: Opened, manifest: Manifest, bytes: Uint8Array, where: string): Promise<void> {
  if (opened.threw) throw new Error(`${where}: readCaptureFile threw ${String(opened.error)}`);
  const { result } = opened;
  if (!result.ok) throw new Error(`${where}: refused: ${result.message}`);
  if (result.capture.version !== 2) throw new Error(`${where}: opened as version 1`);
  const { blob, ...opened2 } = result.capture;
  expect(opened2, `${where}: a different manifest`).toEqual(manifest);
  expect(bytesEqual(new Uint8Array(await blob.arrayBuffer()), bytes), `${where}: different video bytes`).toBe(true);
}

/** Refused in a sentence, or the Original_Content; never a throw and never different content. */
export async function expectRefusedOrOriginal(opened: Opened, manifest: Manifest, bytes: Uint8Array, where: string): Promise<void> {
  if (opened.threw) throw new Error(`${where}: readCaptureFile threw ${String(opened.error)}`);
  const { result } = opened;
  if (!result.ok) {
    if (!isRefusalSentence(result.message)) throw new Error(`${where}: not a refusal sentence: ${result.message}`);
    return;
  }
  await expectOriginal(opened, manifest, bytes, `${where}: accepted`);
}
