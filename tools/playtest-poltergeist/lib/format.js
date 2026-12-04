// Generated from src/capture/format.ts by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: node tools/playtest-poltergeist/build-lib.mjs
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
 * Both versions may include world: { unit, yUp } (defaults to pixels growing downward),
 * camera: [{ t, x, y, width, height }], and tracks: [{ name, space, trail?, samples }].
 * World rectangles start at their bottom left with yUp, otherwise at their top left.
 * Screen rectangles use top-left canvas fractions. A track sample adds optional covered (0..1)
 * to a timed rectangle, or is { t, gone: true }. Reports hold until the next change.
 * A capture shows what the game drew and which inputs reached the canvas. It says nothing about what a player noticed.
 */

export const CAPTURE_FORMAT = 'poltergeist-capture';
export const CAPTURE_VERSION = 1;
/** Larger files are refused before they are read: 64 MB of JSON is about 1,500 frames at the default size. */
export const MAX_CAPTURE_BYTES = 64 * 1024 * 1024;

                                                          
                                                                                               
                                                         
                                                                                   
                                                           
                                                              
                                                                         
                                                                     
                                                                                                                 

                       
                      
                          
                         
                                
               
                
                    
                                          
              
                         
                       
 

                                                                                         
                                                    
             
                          
                                                                                           
 
                                                                  
                                                   
                                                                                
                                                                                            

const INPUT_KINDS = new Set(['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup']);
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function megabytes(bytes        )         {
  return (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
}

/** Shared by the file check before reading and the text check in `parseCapture`. */
export function tooLargeMessage(bytes        )         {
  return `That capture weighs ${megabytes(bytes)}. I hold up to ${megabytes(MAX_CAPTURE_BYTES)} in memory. Record a shorter run, or lower fps or maxWidth.`;
}

export const emptyCaptureMessage = 'That file is empty, so I have nothing to show. Choose a .poltergeist.json or .poltergeist.zip saved by the recorder.';

export function unreadableCaptureMessage(cause         )         {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return `The browser would not hand me that file (${reason}). Choose it again.`;
}

class Reject extends Error {}
function fail(message        )        { throw new Reject(message); }

const isObject = (v         )                               => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v         )              => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isUnit = (v         )              => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const isText = (v         )              => typeof v === 'string' && v.trim() !== '';

function list(doc                         , field        )            {
  const value = doc[field];
  if (!Array.isArray(value)) fail(`I find no ${field} list in this capture. Save it again from the recorder.`);
  return value             ;
}

function byTime                         (items     )      {
  return items.map((item, i) => ({ item, i })).sort((a, b) => a.item.t - b.item.t || a.i - b.i).map(e => e.item);
}

function reportedFields(doc                         , frames                 )                                                   {
  const result                                                   = {};
  const refuse = (reason        )        => fail('I ' + reason + '. Record the capture again.');
  let frameTimes                         ;
  let count = 0;
  function samples(value         , label        )            {
    if (!Array.isArray(value)) return refuse('need a sample list for ' + label);
    count += value.length;
    if (count > 200_000) return refuse('can read up to 200,000 reported samples');
    return value;
  }
  function timed(value         , label        ) {
    if (!isObject(value) || !isTime(value.t)) return refuse('need a non-negative sample time for ' + label);
    frameTimes ??= new Set(frames.map(frame => frame.t));
    if (!frameTimes.has(value.t)) return refuse('cannot match a sample for ' + label + ' to a listed frame');
    return value                                           ;
  }
  function rectangle(value                                         , label        )               {
    const { t, x, y, width, height } = value;
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)
      || typeof width !== 'number' || !Number.isFinite(width) || width <= 0
      || typeof height !== 'number' || !Number.isFinite(height) || height <= 0)
      return refuse('need a finite rectangle with positive width and height for ' + label);
    return { t, x, y, width, height };
  }
  if ('world' in doc) {
    const w = doc.world;
    if (!isObject(w) || !isText(w.unit) || typeof w.yUp !== 'boolean') return refuse('need a world unit and a boolean yUp');
    result.world = { unit: w.unit, yUp: w.yUp };
  }
  if ('camera' in doc) {
    result.camera = byTime(samples(doc.camera, 'the camera').map(item => {
      const value = timed(item, 'the camera');
      if ('gone' in value || 'covered' in value) return refuse('only expect positions for the camera');
      return rectangle(value, 'the camera');
    }));
  }
  if ('tracks' in doc) {
    if (!Array.isArray(doc.tracks)) return refuse('need a list of tracks');
    if (doc.tracks.length > 64) return refuse('can follow up to 64 tracks');
    const names = new Set        ();
    result.tracks = doc.tracks.map((track         )              => {
      if (!isObject(track) || !isText(track.name) || track.name.length > 60)
        return refuse('need a track name of 1 to 60 characters');
      const { name, space, trail } = track;
      if (names.has(name)) return refuse('found two tracks named ' + name);
      names.add(name);
      if (space !== 'world' && space !== 'screen') return refuse('need world or screen coordinates for ' + name);
      if (trail !== undefined && typeof trail !== 'boolean') return refuse('need a boolean trail setting for ' + name);
      const positions = samples(track.samples, name).map((item)              => {
        const value = timed(item, name);
        if ('gone' in value) {
          if (value.gone !== true || ['x', 'y', 'width', 'height', 'covered'].some(k => k in value))
            return refuse('need only a time and gone set to true when ' + name + ' leaves');
          return { t: value.t, gone: true };
        }
        const rect = rectangle(value, name);
        if (value.covered === undefined) return rect;
        if (!isUnit(value.covered)) return refuse('need a covered share from 0 to 1 for ' + name);
        return { ...rect, covered: value.covered };
      });
      return { name, space, ...(trail !== undefined && { trail }), samples: byTime(positions) };
    });
  }
  return result;
}

function check(doc         , zipped         )                                {
  if (!isObject(doc) || doc.format !== CAPTURE_FORMAT)
    fail('This isn’t one of my captures. Choose a file saved by the Poltergeist recorder, ending in .poltergeist.json or .poltergeist.zip.');
  const d = doc                           ;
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
    || (size.width          ) <= 0 || (size.height          ) <= 0)
    fail('I find no frame size in whole pixels. Save the capture again from the recorder.');
  if (typeof d.fps !== 'number' || !Number.isFinite(d.fps) || d.fps <= 0)
    fail('I find no frame rate in this capture. Save it again from the recorder.');
  const frames = list(d, 'frames');
  if (!frames.length) fail('I find no frames in this capture. Record for at least a moment, then save.');
  const timed = frames.map((f, i) => {
    if (!isObject(f) || !isTime(f.t)) return fail(`I find no time on frame ${i + 1}. Record the capture again.`);
    return { t: f.t };
  });
  const inputs = list(d, 'inputs').map((e, i)               => {
    if (!isObject(e) || !isTime(e.t) || typeof e.kind !== 'string' || !INPUT_KINDS.has(e.kind))
      return fail(`I don’t recognise input ${i + 1} as a pointer or key event with a time. Record the capture again.`);
    if ((e.x !== undefined && !isUnit(e.x)) || (e.y !== undefined && !isUnit(e.y)))
      return fail(`I place input ${i + 1} outside the canvas. Positions run from 0 to 1. Record the capture again.`);
    if (e.key !== undefined && typeof e.key !== 'string')
      return fail(`I need text for the key in input ${i + 1}. Record the capture again.`);
    const input               = { t: e.t, kind: e.kind };
    if (e.x !== undefined) input.x = e.x          ;
    if (e.y !== undefined) input.y = e.y          ;
    if (e.key !== undefined) input.key = e.key          ;
    return input;
  });
  const marks = list(d, 'marks').map((m, i)              => {
    if (!isObject(m) || !isTime(m.t) || !isText(m.label))
      return fail(`I need a time and a label for mark ${i + 1}. Call mark("takeoff") with a name and record again.`);
    return { t: m.t, label: m.label };
  });
  const common = {
    format: CAPTURE_FORMAT                         , game: d.game          , build: d.build          ,
    startedAt: d.startedAt          , size: { width: size.width          , height: size.height           },
    fps: d.fps          , inputs: byTime(inputs), marks: byTime(marks),
    ...reportedFields(d, timed),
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
    const { image } = frames[i]                           ;
    if (typeof image !== 'string' || !JPEG.test(image))
      return fail(`I only show JPEG frames, and frame ${i + 1} isn’t one. Record the capture again.`);
    return { t, image };
  });
  return { ...common, version: 1, frames: byTime(images) };
}

/** A standalone file carries JPEGs. A ZIP manifest keeps frame-code order and refers to its video. */
                                                                                       
                                                                                     
export function parseCapture(text        , zipped = false)                                             {
  // Characters stand in for bytes: the recorder writes ASCII, and counting is cheaper than encoding.
  if (text.length > MAX_CAPTURE_BYTES) return { ok: false, message: tooLargeMessage(text.length) };
  if (text.trim() === '') return { ok: false, message: emptyCaptureMessage };
  let doc         ;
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
