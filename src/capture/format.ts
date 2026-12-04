/**
 * The Poltergeist capture formats. Version 1 is a standalone JSON file.
 *
 * Version 2 is a ZIP with capture.json and video.webm or video.mp4. Its manifest has
 * version: 2, frames: [{ t }], and video: { file, mimeType, codeRows: 8, codeBits: 20 }.
 * Frame indices are encoded in the eight rows below the picture. Times include encoder lead-in.
 * The opened video Blob is attached in memory only. Version 1 looks like this:
 *
 * ```text
 * {
 *   format: "poltergeist-capture",
 *   version: 1,
 *   game: "ledge-hop",                  // name the game gave the recorder
 *   build: "a",                         // build label the game gave the recorder
 *   startedAt: "2026-12-03T10:15:00.000Z",
 *   size: { width: 480, height: 270 },  // pixels of every stored frame
 *   fps: 4,                             // frames per second requested
 *   frames: [{ t: 0, image: "data:image/jpeg;base64,..." }],
 *   inputs: [{ t: 812, kind: "keydown", key: " " }, { t: 900, kind: "pointerdown", x: 0.42, y: 0.8 }],
 *   marks:  [{ t: 812, label: "takeoff" }]
 * }
 * ```
 *
 * - `t` is whole or fractional milliseconds from the start of the recording.
 * - `image` is a JPEG data URL of the canvas, scaled to `size`.
 * - `kind` is the DOM event type: pointerdown, pointermove, pointerup, keydown or keyup.
 * - `x` and `y` run from 0 (left, top) to 1 (right, bottom) across the canvas. `key` is `KeyboardEvent.key`.
 * - `marks` are moments the game named, such as "takeoff" or "tapped Hook".
 *
 * A capture shows what the game drew and which inputs reached the canvas. It says nothing about what a player noticed.
 */

export const CAPTURE_FORMAT = 'poltergeist-capture';
export const CAPTURE_VERSION = 1;
/** Larger files are refused before they are read: 64 MB of JSON is about 1,500 frames at the default size. */
export const MAX_CAPTURE_BYTES = 64 * 1024 * 1024;

export interface CaptureFrame { t: number; image: string }
export interface CaptureInput { t: number; kind: string; x?: number; y?: number; key?: string }
export interface CaptureMark { t: number; label: string }
interface CaptureBase {
  format: typeof CAPTURE_FORMAT;
  game: string;
  build: string;
  startedAt: string;
  size: { width: number; height: number };
  fps: number;
  inputs: CaptureInput[];
  marks: CaptureMark[];
}

export interface FramesCapture extends CaptureBase { version: 1; frames: CaptureFrame[] }
export interface VideoManifest extends CaptureBase {
  version: 2;
  frames: { t: number }[];
  video: { file: 'video.webm' | 'video.mp4'; mimeType: string; codeRows: 8; codeBits: 20 };
}
export interface VideoCapture extends VideoManifest { blob: Blob }
export type Capture = FramesCapture | VideoCapture;
type ParseResult<T> = { ok: true; capture: T } | { ok: false; message: string };
export type CaptureResult = { ok: true; capture: Capture } | { ok: false; message: string };

const INPUT_KINDS = new Set(['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup']);
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
}

/** Shared by the file check before reading and the text check in `parseCapture`. */
export function tooLargeMessage(bytes: number): string {
  return `That capture weighs ${megabytes(bytes)}. I hold up to ${megabytes(MAX_CAPTURE_BYTES)} in memory. Record a shorter run, or lower fps or maxWidth.`;
}

export const emptyCaptureMessage = 'That file is empty, so I have nothing to show. Choose a .poltergeist.json or .poltergeist.zip saved by the recorder.';

export function unreadableCaptureMessage(cause: unknown): string {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return `The browser would not hand me that file (${reason}). Choose it again.`;
}

class Reject extends Error {}
function fail(message: string): never { throw new Reject(message); }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isUnit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function list(doc: Record<string, unknown>, field: string): unknown[] {
  const value = doc[field];
  if (!Array.isArray(value)) fail(`I find no ${field} list in this capture. Save it again from the recorder.`);
  return value as unknown[];
}

function byTime<T extends { t: number }>(items: T[]): T[] {
  return items.map((item, i) => ({ item, i })).sort((a, b) => a.item.t - b.item.t || a.i - b.i).map(e => e.item);
}

function check(doc: unknown, zipped: boolean): FramesCapture | VideoManifest {
  if (!isObject(doc) || doc.format !== CAPTURE_FORMAT)
    fail('This isn’t one of my captures. Choose a file saved by the Poltergeist recorder, ending in .poltergeist.json or .poltergeist.zip.');
  const d = doc as Record<string, unknown>;
  if (d.version === 2 && !zipped)
    fail('This capture is version 2. I read version 1 as plain JSON and version 2 from a zip. Choose the complete .poltergeist.zip.');
  if (zipped && d.version !== 2) fail('I need a version 2 manifest in this zip. Record it again.');
  if (d.version !== 1 && d.version !== 2)
    fail(`This capture is version ${String(d.version)}. I read versions 1 and 2. Record it again with this recorder.`);
  if (!isText(d.game)) fail('I don’t know which game this is. Pass game to createRecorder and record again.');
  if (!isText(d.build)) fail('I don’t know which build this is. Pass build to createRecorder and record again.');
  if (typeof d.startedAt !== 'string' || Number.isNaN(Date.parse(d.startedAt)))
    fail('I can’t tell when this capture started. Save it again from the recorder.');
  const size = d.size;
  if (!isObject(size) || !Number.isInteger(size.width) || !Number.isInteger(size.height)
    || (size.width as number) <= 0 || (size.height as number) <= 0)
    fail('I find no frame size in whole pixels. Save the capture again from the recorder.');
  if (typeof d.fps !== 'number' || !Number.isFinite(d.fps) || d.fps <= 0)
    fail('I find no frame rate in this capture. Save it again from the recorder.');
  const frames = list(d, 'frames');
  if (!frames.length) fail('I find no frames in this capture. Record for at least a moment, then save.');
  const timed = frames.map((f, i) => {
    if (!isObject(f) || !isTime(f.t)) return fail(`I find no time on frame ${i + 1}. Record the capture again.`);
    return { t: f.t };
  });
  const inputs = list(d, 'inputs').map((e, i): CaptureInput => {
    if (!isObject(e) || !isTime(e.t) || typeof e.kind !== 'string' || !INPUT_KINDS.has(e.kind))
      return fail(`I don’t recognise input ${i + 1} as a pointer or key event with a time. Record the capture again.`);
    if ((e.x !== undefined && !isUnit(e.x)) || (e.y !== undefined && !isUnit(e.y)))
      return fail(`I place input ${i + 1} outside the canvas. Positions run from 0 to 1. Record the capture again.`);
    if (e.key !== undefined && typeof e.key !== 'string')
      return fail(`I need text for the key in input ${i + 1}. Record the capture again.`);
    const input: CaptureInput = { t: e.t, kind: e.kind };
    if (e.x !== undefined) input.x = e.x as number;
    if (e.y !== undefined) input.y = e.y as number;
    if (e.key !== undefined) input.key = e.key as string;
    return input;
  });
  const marks = list(d, 'marks').map((m, i): CaptureMark => {
    if (!isObject(m) || !isTime(m.t) || !isText(m.label))
      return fail(`I need a time and a label for mark ${i + 1}. Call mark("takeoff") with a name and record again.`);
    return { t: m.t, label: m.label };
  });
  const common = {
    format: CAPTURE_FORMAT as typeof CAPTURE_FORMAT, game: d.game as string, build: d.build as string,
    startedAt: d.startedAt as string, size: { width: size.width as number, height: size.height as number },
    fps: d.fps as number, inputs: byTime(inputs), marks: byTime(marks),
  };
  if (d.version === 2) {
    const video = d.video;
    if (!isObject(video) || (video.file !== 'video.webm' && video.file !== 'video.mp4'))
      return fail('I find no WebM or MP4 video file named in this capture. Record it again.');
    if (typeof video.mimeType !== 'string' || video.mimeType.split(';')[0] !== 'video/' + video.file.slice(6))
      return fail('I find no matching video type in this capture. Record it again.');
    if (video.codeRows !== 8 || video.codeBits !== 20)
      return fail('I need eight code rows and twenty bits to recognise a frame. Record it again.');
    const { width, height } = common.size;
    if (width < 160 || width % 2 || height % 2)
      return fail('I need even picture dimensions and at least 160 pixels across to read the frame code. Record it again.');
    if (timed.length > 0xfffff || timed.some((f, i) => i > 0 && f.t < timed[i - 1].t))
      return fail('I cannot match these frame codes to times in order. Record it again.');
    return { ...common, version: 2, frames: timed, video: { file: video.file, mimeType: video.mimeType, codeRows: 8, codeBits: 20 } };
  }
  const images = timed.map(({ t }, i) => {
    const { image } = frames[i] as Record<string, unknown>;
    if (typeof image !== 'string' || !JPEG.test(image))
      return fail(`I only show JPEG frames, and frame ${i + 1} isn’t one. Record the capture again.`);
    return { t, image };
  });
  return { ...common, version: 1, frames: byTime(images) };
}

/** A standalone file carries JPEGs. A ZIP manifest keeps frame-code order and refers to its video. */
export function parseCapture(text: string, zipped?: false): ParseResult<FramesCapture>;
export function parseCapture(text: string, zipped: true): ParseResult<VideoManifest>;
export function parseCapture(text: string, zipped = false): ParseResult<FramesCapture | VideoManifest> {
  // Characters stand in for bytes: the recorder writes ASCII, and counting is cheaper than encoding.
  if (text.length > MAX_CAPTURE_BYTES) return { ok: false, message: tooLargeMessage(text.length) };
  if (text.trim() === '') return { ok: false, message: emptyCaptureMessage };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `This file isn’t JSON I can parse (${reason}). Save the capture again from the recorder.` };
  }
  try {
    return { ok: true, capture: check(doc, zipped) };
  } catch (err) {
    if (err instanceof Reject) return { ok: false, message: err.message };
    throw err;
  }
}
