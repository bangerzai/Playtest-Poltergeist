// Capture logic for the Playtest Poltergeist Power. Every word about what was drawn comes from ./lib, generated from src/capture.
import {openAsBlob} from "node:fs";
import {sourceFile} from "./journal.mjs";
import {readCaptureFile} from "./lib/readFile.js";
import {captureLength, describeCapture, frameIndexAt, occurrence, ordinal, positionText, seconds} from "./lib/timeline.js";
import {matchMoment, sameShape, shapeMismatch} from "./lib/pair.js";
import {
  fullTarget, nextFullReport, notReported, reportSentence, sampleAt, timingText, trackNames, verdictAt
} from "./lib/reported.js";

export const BASIS = "From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed.";
export const NEARBY_MS = 500;
export const CAPTURE_SCREEN = "?mode=judge&replay=capture";
export const MAX_CAPTURE_FILE = 1024 ** 3; // the reader's own ZIP limit

/** Confine the path to the workspace, open it as a file-backed Blob and parse it with the app's reader. */
export async function loadCapture(root, relativePath) {
  let found;
  try {
    found = await sourceFile(root, relativePath, MAX_CAPTURE_FILE);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      throw new Error("I find no file at " + relativePath + " in this game workspace.");
    }
    throw error;
  }
  const result = await readCaptureFile(await openAsBlob(found.file));
  if (!result.ok) throw new Error(result.message);
  return {name: found.name, capture: result.capture};
}

function markCount(n, label) {
  return n + " mark" + (n === 1 ? "" : "s") + " '" + label + "'";
}

/** The time a selector points at: a mark label with its occurrence (default 1), or a time in milliseconds. */
export function resolveMoment(capture, {mark, occurrence: wanted = 1, t} = {}) {
  const hasMark = mark !== undefined && mark !== null;
  const hasTime = t !== undefined && t !== null;
  if (hasMark && hasTime) throw new Error("Give either a mark label or a time in milliseconds, not both.");
  if (!hasMark && !hasTime) throw new Error("Give a mark label or a time in milliseconds.");
  if (hasTime) {
    const length = captureLength(capture);
    if (!(t >= 0 && t <= length)) {
      throw new Error("That time is outside this capture, which runs from 0 to " + seconds(length) + ".");
    }
    return {t, mark: null};
  }
  const marks = capture.marks;
  let count = 0;
  for (let i = 0; i < marks.length; i++) {
    if (marks[i].label !== mark) continue;
    count++;
    if (occurrence(marks, i) === wanted) return {t: marks[i].t, mark: {label: mark, occurrence: wanted}};
  }
  if (!count) {
    if (!marks.length) throw new Error("This capture has no mark '" + mark + "'. It has no marks at all.");
    const counts = new Map();
    for (const m of marks) counts.set(m.label, (counts.get(m.label) ?? 0) + 1);
    const list = [...counts].map(([label, n]) => "'" + label + "' (" + n + ")").join(", ");
    throw new Error("This capture has no mark '" + mark + "'. Its marks are " + list + ".");
  }
  throw new Error("This capture has " + markCount(count, mark) + ", so there is no " + ordinal(wanted) + ".");
}

/** One tracked thing at time t, in the words the capture screen uses. */
export function thingAt(capture, track, t) {
  const verdict = verdictAt(capture, track, t);
  const target = fullTarget(verdict);
  const untilFullMs = target ? nextFullReport(capture, track, t, target) : null;
  const timing = target ? timingText(target, untilFullMs) : "";
  return {
    name: track.name, space: track.space, state: verdict.state, text: verdict.text,
    sentence: reportSentence(track.name, verdict, timing), timing: timing || null,
    waitsFor: target, untilFullMs, gaps: verdict.gaps ?? null,
    onScreen: verdict.onScreen ?? null, visible: verdict.visible ?? null, covered: verdict.covered ?? null
  };
}

/** What a capture holds: who recorded it, how long, which inputs, marks and tracked things it reported. */
export function describeCaptureFile(name, capture) {
  const lengthMs = captureLength(capture);
  const byKind = {};
  for (const input of capture.inputs) byKind[input.kind] = (byKind[input.kind] ?? 0) + 1;
  return {
    capture: name, game: capture.game, build: capture.build, version: capture.version,
    startedAt: capture.startedAt, lengthMs, length: seconds(lengthMs),
    size: {width: capture.size.width, height: capture.size.height},
    frames: capture.frames.length, fps: capture.fps,
    summary: describeCapture(capture),
    inputs: {total: capture.inputs.length, byKind},
    marks: capture.marks.map((m, i) => ({label: m.label, t: m.t, time: seconds(m.t), occurrence: occurrence(capture.marks, i)})),
    tracks: (capture.tracks ?? []).map(track => ({
      name: track.name, space: track.space, samples: track.samples.length, trail: track.trail ?? false,
      reportsCover: track.samples.some(s => s.covered !== undefined)
    })),
    camera: {reported: capture.camera !== undefined, samples: capture.camera?.length ?? 0},
    world: {unit: capture.world?.unit ?? "px", reported: capture.world !== undefined, yUp: capture.world?.yUp ?? false},
    basis: BASIS
  };
}

function cameraAt(capture, t) {
  const view = sampleAt(capture.camera ?? [], t);
  return view ? {x: view.x, y: view.y, width: view.width, height: view.height} : null;
}

/** What the game reported at one moment: the frame on screen, nearby inputs, the camera and every tracked thing. */
export function captureMoment(name, capture, selector) {
  const {t, mark} = resolveMoment(capture, selector);
  const index = frameIndexAt(capture, t);
  const nearby = capture.inputs.filter(input => Math.abs(input.t - t) <= NEARBY_MS);
  return {
    capture: name, game: capture.game, build: capture.build,
    t, time: seconds(t), mark,
    frame: index + 1, frames: capture.frames.length, position: positionText(capture, t),
    inputsNearby: {windowMs: NEARBY_MS, count: nearby.length, of: capture.inputs.length, inputs: nearby.map(input => ({...input}))},
    camera: cameraAt(capture, t),
    things: (capture.tracks ?? []).map(track => thingAt(capture, track, t)),
    basis: BASIS
  };
}

function side(loaded, t) {
  const {name, capture} = loaded;
  return {
    capture: name, build: capture.build, t, time: seconds(t),
    frame: frameIndexAt(capture, t) + 1, frames: capture.frames.length, position: positionText(capture, t)
  };
}

function thingIn(capture, trackName, t) {
  const track = (capture.tracks ?? []).find(candidate => candidate.name === trackName);
  return track ? thingAt(capture, track, t) : {state: notReported, sentence: reportSentence(trackName, undefined)};
}

/** The same moment in two builds, matched as the capture screen matches it, with every tracked thing side by side. */
export function compareCaptures(a, b, selector) {
  if (!sameShape(a.capture, b.capture)) throw new Error(shapeMismatch(a.capture, b.capture));
  const {t: tA} = resolveMoment(a.capture, selector);
  const moment = matchMoment(a.capture, b.capture, tA);
  return {
    a: side(a, moment.tA), b: side(b, moment.tB),
    match: {sentence: moment.sentence, anchor: moment.anchor, offsetMs: moment.offset, ended: moment.ended},
    things: trackNames(a.capture, b.capture).map(trackName => ({
      name: trackName, a: thingIn(a.capture, trackName, moment.tA), b: thingIn(b.capture, trackName, moment.tB)
    })),
    basis: BASIS
  };
}

/** The picture on screen at a moment: the stored JPEG for version 1, a pointer to the capture screen for version 2. */
export function captureFrame(name, capture, selector) {
  const {t, mark} = resolveMoment(capture, selector);
  const index = frameIndexAt(capture, t);
  const frames = capture.frames.length;
  const info = {
    capture: name, version: capture.version, t, time: seconds(t), mark,
    frame: index + 1, frames, position: positionText(capture, t), basis: BASIS
  };
  if (capture.version === 1) {
    const image = capture.frames[index].image;
    return {info, image: {mimeType: "image/jpeg", data: image.slice(image.indexOf(",") + 1)}};
  }
  info.message = "The picture for frame " + (index + 1) + " of " + frames + " at " + seconds(t)
    + " is inside this capture's video. Open the capture in the capture screen (" + CAPTURE_SCREEN + ") to see it.";
  return {info};
}
