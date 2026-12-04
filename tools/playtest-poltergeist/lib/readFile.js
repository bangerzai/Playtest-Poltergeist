// Generated from src/capture/readFile.ts by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: node tools/playtest-poltergeist/build-lib.mjs
import { emptyCaptureMessage, MAX_CAPTURE_BYTES, parseCapture, tooLargeMessage, unreadableCaptureMessage,                    } from './format.js';

const MAX_ZIP = 1024 ** 3;
const MAX_MANIFEST = 16 * 1024 ** 2;
class ArchiveError extends Error {}
function refuse(reason        )        { throw new ArchiveError(reason + ' Choose a .poltergeist.zip saved by the recorder.'); }
function damaged()        { return refuse('I cannot follow the directory in this zip.'); }
function zip64()        { return refuse('I cannot open ZIP64 captures.'); }

async function view(file      , start        , length        )                                 {
  if (start < 0 || start + length > file.size) damaged();
  return new DataView(await file.slice(start, start + length).arrayBuffer());
}
const u16 = (v          , at        ) => v.getUint16(at, true);
const u32 = (v          , at        ) => v.getUint32(at, true);
const filename = (v          , start        , length        ) =>
  new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + start, length));

function checkExtra(v          , start        , length        ) {
  const end = start + length;
  while (start < end) {
    if (start + 4 > end) damaged();
    if (u16(v, start) === 1) zip64();
    start += 4 + u16(v, start + 2);
  }
  if (start !== end) damaged();
}
function checkEncoding(flags        , method        ) {
  if (flags & 0x41) refuse('I cannot open encrypted captures.');
  if (method !== 0 && method !== 8) refuse('I can only open stored or deflated zip entries.');
}
                                                                                                  

async function directory(file      ) {
  const tailStart = Math.max(0, file.size - 65557);
  const tail = await view(file, tailStart, file.size - tailStart);
  let end = tail.byteLength - 22;
  while (end >= 0 && !(u32(tail, end) === 0x06054b50 && end + 22 + u16(tail, end + 20) === tail.byteLength)) end--;
  if (end < 0) damaged();
  const count = u16(tail, end + 10), size = u32(tail, end + 12), start = u32(tail, end + 16);
  if (count === 65535 || size === 0xffffffff || start === 0xffffffff ||
      (end >= 20 && u32(tail, end - 20) === 0x07064b50)) zip64();
  if (u16(tail, end + 4) || u16(tail, end + 6) || u16(tail, end + 8) !== count)
    refuse('I cannot open a zip split across disks.');
  if (start + size !== tailStart + end) damaged();
  const entries = new Map               ();
  let at = start, pageStart = -1, page = new DataView(new ArrayBuffer(0));
  async function pageAt(length        ) {
    if (at + length > start + size) damaged();
    if (at < pageStart || at + length > pageStart + page.byteLength) {
      pageStart = at;
      page = await view(file, at, Math.min(start + size - at, Math.max(65536, length)));
    }
    return new DataView(page.buffer, at - pageStart, length);
  }
  for (let i = 0; i < count; i++) {
    const h = await pageAt(46);
    if (u32(h, 0) !== 0x02014b50) damaged();
    const method = u16(h, 10), compressed = u32(h, 20), size = u32(h, 24), offset = u32(h, 42);
    checkEncoding(u16(h, 8), method);
    if ([compressed, size, offset].includes(0xffffffff) || u16(h, 34) === 65535) zip64();
    if (u16(h, 34) || (method === 0 && compressed !== size)) damaged();
    const names = u16(h, 28), extra = u16(h, 30), comment = u16(h, 32);
    at += 46;
    const fields = await pageAt(names + extra);
    const name = filename(fields, 0, names);
    checkExtra(fields, names, extra);
    if (['capture.json', 'video.webm', 'video.mp4'].includes(name)) {
      if (entries.has(name)) refuse('I found two entries with the same capture filename.');
      entries.set(name, { name, size, compressed, offset, method });
    }
    at += names + extra + comment;
  }
  if (at !== start + size) damaged();
  return { entries, start };
}

async function entryBlob(file      , entry       , limit        , directoryStart        , type        ) {
  if (entry.size > limit) refuse(entry.name === 'capture.json' ? 'I can read up to 16 MB of capture.json.' : 'I can open up to 1 GB of video.');
  const h = await view(file, entry.offset, 30);
  if (u32(h, 0) !== 0x04034b50) damaged();
  checkEncoding(u16(h, 6), u16(h, 8));
  if (u32(h, 18) === 0xffffffff || u32(h, 22) === 0xffffffff) zip64();
  if (u16(h, 8) !== entry.method) damaged();
  const names = u16(h, 26), extra = u16(h, 28);
  const fields = await view(file, entry.offset + 30, names + extra);
  if (filename(fields, 0, names) !== entry.name) damaged();
  checkExtra(fields, names, extra);
  const start = entry.offset + 30 + names + extra;
  if (start + entry.compressed > directoryStart) damaged();
  const data = file.slice(start, start + entry.compressed, type);
  if (entry.method === 0) return data;
  if (typeof DecompressionStream === 'undefined') refuse('I need a browser with raw deflate support to open this zip.');
  // Keep decoded chunks out of the JS heap as the browser backs the resulting Blob.
  let size = 0;
  const bounded = new TransformStream                                                  ({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > entry.size) damaged();
      controller.enqueue(chunk);
    },
    flush() { if (size !== entry.size) damaged(); },
  });
  const inflated = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(bounded);
  return new Response(inflated, { headers: { 'Content-Type': type } }).blob();
}

async function readZip(file      )                         {
  if (file.size > MAX_ZIP) refuse('I can open zip captures up to 1 GB.');
  const { entries, start } = await directory(file);
  const manifest = entries.get('capture.json');
  if (!manifest) refuse('I find no capture.json in this zip.');
  const json = await entryBlob(file, manifest, MAX_MANIFEST, start, 'application/json');
  const result = parseCapture(await json.text(), true);
  if (!result.ok) return result;
  const { video } = result.capture;
  const entry = entries.get(video.file);
  if (!entry?.size) return refuse('I find no recorded ' + video.file + ' in this zip.');
  const blob = await entryBlob(file, entry, MAX_ZIP, start, video.mimeType);
  return { ok: true, capture: { ...result.capture, blob } };
}

export async function readCaptureFile(file      )                         {
  if (!file.size) return { ok: false, message: emptyCaptureMessage };
  try {
    if (file.size >= 4 && typeof file.slice === 'function' && u32(await view(file, 0, 4), 0) === 0x04034b50)
      return await readZip(file);
    if (file.size > MAX_CAPTURE_BYTES) return { ok: false, message: tooLargeMessage(file.size) };
    return parseCapture(await file.text());
  } catch (err) {
    return { ok: false, message: err instanceof ArchiveError ? err.message : unreadableCaptureMessage(err) };
  }
}
