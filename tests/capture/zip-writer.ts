import { vi } from 'vitest';

/**
 * Test_Zip_Writer (recorder-checks, review-1): writes a zip by hand the way other zip tools write one
 * (Windows Explorer, macOS Finder, 7-Zip, Python zipfile), so the capture reader can be checked against archives
 * it did not write itself. It shares no code with src/capture/readFile.ts or the recorder: CRC-32 and raw deflate
 * come from node:zlib. Test code only; the name does not match *.test.ts, so Vitest does not collect it.
 *
 * Layout: for each entry a local header, its name and local extra fields, the entry data (stored or raw-deflated)
 * and, when general purpose bit 3 is set, a Data_Descriptor (local CRC-32 and sizes 0, the real values after the
 * data, with or without the 0x08074b50 signature); then one central header per entry with name, central extra
 * fields and entry comment; then the end record with the archive comment. Nothing is ZIP64 unless a caller asks for
 * it by passing an extra field with header ID 0x0001 or by patching the returned bytes at the returned offsets.
 */

// Imported through Vitest because the project has no Node type definitions (as zip-archive.property.test.ts does).
const zlib = await vi.importActual<{
  crc32(data: Uint8Array, value?: number): number;
  deflateRawSync(data: Uint8Array): Uint8Array;
}>('node:zlib');
const nodeBuffer = await vi.importActual<{ Blob: typeof Blob }>('node:buffer');

/** Node's own Blob, which has stream() (jsdom's does not), so the reader can inflate deflated entries. */
export const StreamingBlob = nodeBuffer.Blob;
export const zlibCrc32 = (bytes: Uint8Array): number => zlib.crc32(bytes);

/** General purpose bits a re-zipping tool may set: deflate options (1, 2), data descriptor (3), UTF-8 names (11). */
export const FLAG_DEFLATE_OPTION_1 = 1 << 1;
export const FLAG_DEFLATE_OPTION_2 = 1 << 2;
export const FLAG_DATA_DESCRIPTOR = 1 << 3;
export const FLAG_UTF8 = 1 << 11;

export interface ExtraField { id: number; data: Uint8Array }

export interface WriterEntry {
  name: string;
  /** The entry's content before compression. */
  data: Uint8Array;
  /** 0 stored, 8 deflated with zlib.deflateRawSync. Default 0. */
  method?: 0 | 8;
  /** Set general purpose bit 3 and write a Data_Descriptor after the data, with or without its signature. */
  dataDescriptor?: false | 'signed' | 'unsigned';
  /** "Version made by", any u16. Default 0x0014. */
  madeBy?: number;
  /** "Version needed to extract". Default 20. */
  versionNeeded?: number;
  /** Further general purpose bits OR-ed in (for example bits 1, 2 and 11). Bit 3 comes from `dataDescriptor`. */
  flags?: number;
  dosTime?: number;
  dosDate?: number;
  internal?: number;
  external?: number;
  comment?: Uint8Array;
  localExtra?: readonly ExtraField[];
  centralExtra?: readonly ExtraField[];
}

export interface WriterOptions { comment?: Uint8Array }

export interface WrittenEntry {
  name: string;
  method: 0 | 8;
  crc: number;
  size: number;
  compressedSize: number;
  /** Offset of the local header. */
  localOffset: number;
  /** First byte of the entry data (after the local name and extra fields). */
  dataStart: number;
  /** One past the last byte of the entry data (the Data_Descriptor, if any, starts here). */
  dataEnd: number;
  /** Offset of the central header and one past its comment. */
  centralOffset: number;
  centralEnd: number;
}

export interface WrittenZip {
  bytes: Uint8Array<ArrayBuffer>;
  entries: WrittenEntry[];
  /** Offset of the first central header. */
  directoryStart: number;
  /** Offset of the end record (the archive comment follows its 22 fixed bytes). */
  endOffset: number;
}

const encode = (s: string) => new TextEncoder().encode(s);

function extraBytes(fields: readonly ExtraField[] = []): Uint8Array {
  const out = new Uint8Array(fields.reduce((n, f) => n + 4 + f.data.length, 0));
  const v = new DataView(out.buffer);
  let at = 0;
  for (const f of fields) {
    v.setUint16(at, f.id, true);
    v.setUint16(at + 2, f.data.length, true);
    out.set(f.data, at + 4);
    at += 4 + f.data.length;
  }
  return out;
}

/** Writes the archive by hand and returns its bytes with the offsets of every entry's data and of the directory. */
export function writeZip(entries: readonly WriterEntry[], options: WriterOptions = {}): WrittenZip {
  const parts: Uint8Array[] = [];
  let offset = 0;
  const push = (bytes: Uint8Array) => { parts.push(bytes); offset += bytes.length; };
  const written: (WrittenEntry & { source: WriterEntry; nameBytes: Uint8Array; flags: number })[] = [];

  for (const e of entries) {
    const method = e.method ?? 0;
    const nameBytes = encode(e.name);
    const compressed = method === 8 ? Uint8Array.from(zlib.deflateRawSync(e.data)) : e.data;
    const crc = zlib.crc32(e.data);
    const descriptor = e.dataDescriptor ?? false;
    const flags = ((e.flags ?? 0) & 0xffff & ~FLAG_DATA_DESCRIPTOR) | (descriptor ? FLAG_DATA_DESCRIPTOR : 0);
    const localExtra = extraBytes(e.localExtra);
    const localOffset = offset;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, e.versionNeeded ?? 20, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    local.setUint16(10, e.dosTime ?? 0, true);
    local.setUint16(12, e.dosDate ?? 0x21, true);
    if (!descriptor) {
      local.setUint32(14, crc, true);
      local.setUint32(18, compressed.length, true);
      local.setUint32(22, e.data.length, true);
    }
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, localExtra.length, true);
    push(new Uint8Array(local.buffer));
    push(nameBytes);
    push(localExtra);
    const dataStart = offset;
    push(compressed);
    const dataEnd = offset;
    if (descriptor) {
      const signed = descriptor === 'signed';
      const d = new DataView(new ArrayBuffer(signed ? 16 : 12));
      let at = 0;
      if (signed) { d.setUint32(0, 0x08074b50, true); at = 4; }
      d.setUint32(at, crc, true);
      d.setUint32(at + 4, compressed.length, true);
      d.setUint32(at + 8, e.data.length, true);
      push(new Uint8Array(d.buffer));
    }
    written.push({
      source: e, nameBytes, flags, name: e.name, method, crc, size: e.data.length, compressedSize: compressed.length,
      localOffset, dataStart, dataEnd, centralOffset: 0, centralEnd: 0,
    });
  }

  const directoryStart = offset;
  for (const w of written) {
    const e = w.source;
    const centralExtra = extraBytes(e.centralExtra);
    const comment = e.comment ?? new Uint8Array(0);
    const h = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x02014b50, true);
    h.setUint16(4, e.madeBy ?? 0x0014, true);
    h.setUint16(6, e.versionNeeded ?? 20, true);
    h.setUint16(8, w.flags, true);
    h.setUint16(10, w.method, true);
    h.setUint16(12, e.dosTime ?? 0, true);
    h.setUint16(14, e.dosDate ?? 0x21, true);
    h.setUint32(16, w.crc, true);
    h.setUint32(20, w.compressedSize, true);
    h.setUint32(24, w.size, true);
    h.setUint16(28, w.nameBytes.length, true);
    h.setUint16(30, centralExtra.length, true);
    h.setUint16(32, comment.length, true);
    h.setUint16(34, 0, true);
    h.setUint16(36, e.internal ?? 0, true);
    h.setUint32(38, (e.external ?? 0) >>> 0, true);
    h.setUint32(42, w.localOffset, true);
    w.centralOffset = offset;
    push(new Uint8Array(h.buffer));
    push(w.nameBytes);
    push(centralExtra);
    push(comment);
    w.centralEnd = offset;
  }

  const endOffset = offset;
  const archiveComment = options.comment ?? new Uint8Array(0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, written.length, true);
  end.setUint16(10, written.length, true);
  end.setUint32(12, endOffset - directoryStart, true);
  end.setUint32(16, directoryStart, true);
  end.setUint16(20, archiveComment.length, true);
  push(new Uint8Array(end.buffer));
  push(archiveComment);

  const bytes = new Uint8Array(offset);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  return {
    bytes,
    entries: written.map(({ source: _s, nameBytes: _n, flags: _f, ...entry }) => entry),
    directoryStart,
    endOffset,
  };
}
