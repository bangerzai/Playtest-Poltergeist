/**
 * The Poltergeist capture format, version 1.
 *
 * A capture is what a canvas game drew, written by `tools/poltergeist-recorder`. It is one JSON object:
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
export interface Capture {
  format: typeof CAPTURE_FORMAT;
  version: typeof CAPTURE_VERSION;
  game: string;
  build: string;
  startedAt: string;
  size: { width: number; height: number };
  fps: number;
  frames: CaptureFrame[];
  inputs: CaptureInput[];
  marks: CaptureMark[];
}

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

export const emptyCaptureMessage = 'That file is empty, so I have nothing to show. Choose a .poltergeist.json saved by the recorder.';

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

function check(doc: unknown): Capture {
  if (!isObject(doc) || doc.format !== CAPTURE_FORMAT)
    fail('This isn’t one of my captures. Choose a file saved by the Poltergeist recorder, ending in .poltergeist.json.');
  const d = doc as Record<string, unknown>;
  if (d.version !== CAPTURE_VERSION)
    fail(`This capture is version ${String(d.version)}. I read version ${CAPTURE_VERSION}. Record it again with this recorder.`);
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
  const frames = list(d, 'frames').map((f, i): CaptureFrame => {
    if (!isObject(f) || !isTime(f.t)) return fail(`I find no time on frame ${i + 1}. Record the capture again.`);
    if (typeof f.image !== 'string' || !JPEG.test(f.image))
      return fail(`I only show JPEG frames, and frame ${i + 1} isn’t one. Record the capture again.`);
    return { t: f.t, image: f.image };
  });
  if (frames.length === 0) fail('I find no frames in this capture. Record for at least a moment, then save.');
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
  return {
    format: CAPTURE_FORMAT, version: CAPTURE_VERSION, game: d.game as string, build: d.build as string,
    startedAt: d.startedAt as string, size: { width: size.width as number, height: size.height as number },
    fps: d.fps as number, frames: byTime(frames), inputs: byTime(inputs), marks: byTime(marks),
  };
}

/** Validate a capture file's text. Returns the capture with every list in time order, or what to fix. */
export function parseCapture(text: string): CaptureResult {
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
    return { ok: true, capture: check(doc) };
  } catch (err) {
    if (err instanceof Reject) return { ok: false, message: err.message };
    throw err;
  }
}
