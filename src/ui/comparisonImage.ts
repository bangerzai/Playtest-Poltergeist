/**
 * "Save comparison image": a local PNG of two original views at one shared world position. Each frame is drawn by
 * the existing versioned renderer from the recording's saved state and copied pixel for pixel at native size; the
 * captions sit outside the frames. The same caption text is stored in a PNG tEXt "Description" chunk. No recording
 * data, no personal metadata and no paths are written. The download is a local Blob; nothing is sent anywhere.
 */
import type { PresentationState } from '../render/presentation';
import { drawFrame } from '../render/scene';
import { resolvePresentationVersion } from '../render/version';
import { bundledFixtures, type Recording } from '../recording';
import type { RoomRevision } from '../sim/room';

export interface ComparisonSide {
  /** "Ghost 1" or "Ghost 2". */
  ghost: string;
  recording: Recording;
  state: PresentationState;
  room: RoomRevision;
  /** Origin as the viewer shows it (human data reads "unverified self-play"). */
  originText: string;
  /** Door state as the viewer shows it. */
  doorText: string;
}

export interface ComparisonText {
  title: string;
  position: string;
  sides: string[][];
  footer: string;
  /** Present only when both recordings replay identical saved data (sameReplayData). */
  sameData?: string;
}

// ---- Shareable identity: imported labels, IDs and builds are free text and never reach the exported file ----

const FIXTURES: ReadonlyArray<{ runId: string; runLabel: string }> = bundledFixtures.map((r) => ({ runId: r.runId, runLabel: r.runLabel }));
/** App-generated run IDs: crypto.randomUUID, the 32-hex fallback, or a bundled fixture ID; "-impN" is the importer's collision suffix. */
const UUID_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32})(?:-imp\d{1,4})?$/i;
/** Build IDs from build-id.mjs: version plus a UTC stamp or a short git hash; "dev" when none was injected. */
const BUILD_ID = /^(?:\d{1,3}\.\d{1,3}\.\d{1,3}\+(?:\d{8}T\d{4}Z|[0-9a-f]{4,40})|dev)$/;
const RUN_LABEL = /^Run \d{1,6}$/;

/** Stable, non-reversible reference for a custom run ID (FNV-1a 32-bit), so the file can be matched locally. */
export function exportReference(runId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < runId.length; i++) {
    h ^= runId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `ref-${h.toString(16).padStart(8, '0')}`;
}

export interface ExportIdentity {
  /** "Run N", a built-in fixture label, or "custom label omitted". */
  label: string;
  /** App-generated or fixture run ID, or "custom ID omitted (ref-xxxxxxxx)". */
  idText: string;
  /** Filename-safe part: the run ID itself when canonical, otherwise the reference. */
  fileRef: string;
  /** A known build format, or "unknown (custom value omitted)". */
  build: string;
  /** True when anything was left out. */
  omitted: boolean;
}

/** The only identity the exported image, its metadata and its filename may contain. */
export function exportIdentity(r: Pick<Recording, 'runId' | 'runLabel' | 'buildId'>): ExportIdentity {
  const fixture = FIXTURES.find((f) => r.runId === f.runId || new RegExp(`^${f.runId}-imp\\d{1,4}$`).test(r.runId));
  const idKnown = !!fixture || UUID_ID.test(r.runId);
  const labelKnown = RUN_LABEL.test(r.runLabel) || FIXTURES.some((f) => f.runLabel === r.runLabel && fixture?.runLabel === r.runLabel);
  const buildKnown = BUILD_ID.test(r.buildId ?? '');
  const ref = exportReference(r.runId);
  return {
    label: labelKnown ? r.runLabel : 'custom label omitted',
    idText: idKnown ? r.runId : `custom ID omitted (${ref})`,
    fileRef: idKnown ? r.runId : ref,
    build: buildKnown && r.buildId ? r.buildId : 'unknown (custom value omitted)',
    omitted: !idKnown || !labelKnown || !buildKnown,
  };
}

/** The caption text. Every export surface (pixels, Description, filename) uses exportIdentity, never the raw values. */
/** One shared sentence: the pair notice on screen and the PNG line (visible and embedded) all use it. */
export const SAME_DATA_TEXT = 'Both views use identical recorded frames and events.';

export function comparisonText(sides: readonly ComparisonSide[], position: { x: number; y: number }, sameData = false): ComparisonText {
  return {
    title: 'Playtest Poltergeist: two original player views at one shared world position',
    position: `Shared world position (x ${position.x}, y ${position.y}). Each frame is a recorded player view at its own tick.`,
    sides: sides.map((s) => {
      const id = exportIdentity(s.recording);
      const key = s.state.keyCollected ? 'collected' : (s.state.keyDrawingState ?? 'unknown');
      return [
        `${s.ghost}: ${id.label} (${s.originText})`,
        `Run ID: ${id.idText}`,
        `Tick ${s.state.tick}. Door ${s.doorText}. Key drawing state: ${key}.`,
        // "Recording build": the build that made the recording, not the build showing it.
        `Recording build ${id.build}. Room revision ${s.room.id}.`,
      ];
    }),
    footer: 'Door and key lines are the drawing states the game recorded for each frame. They do not say what a player noticed.',
    ...(sameData ? { sameData: SAME_DATA_TEXT } : {}),
  };
}

const PAD = 24;
const GAP = 24;
const TITLE_FONT = 'bold 20px Georgia, serif';
const TEXT_FONT = '15px system-ui, "Segoe UI", sans-serif';
const LINE = 22;
const INK = '#0f1117';
const IVORY = '#efe6d0';
const DIM = '#c9c0aa';
const BRASS = '#b08d4a';

export interface ComparisonImage {
  canvas: HTMLCanvasElement;
  /** Top-left of each frame in the image, in pixels. */
  frames: Array<{ x: number; y: number; w: number; h: number }>;
  text: ComparisonText;
}

/** Compose the image. Frames are copied with putImageData, so their pixels are exactly the renderer's. */
export function composeComparison(sides: readonly ComparisonSide[], position: { x: number; y: number }, sameData = false): ComparisonImage | null {
  if (sides.length !== 2) return null;
  const text = comparisonText(sides, position, sameData);
  const fw = sides.map((s) => s.recording.viewport.width);
  const fh = sides.map((s) => s.recording.viewport.height);
  const width = PAD + fw[0] + GAP + fw[1] + PAD;
  const top = PAD + LINE + 8 + LINE + 16; // title, position line, spacing
  const frameH = Math.max(fh[0], fh[1]);
  const captionTop = top + frameH + 14;
  const extra = text.sameData ? LINE + 4 : 0; // the identical-data line sits between captions and footer
  const height = captionTop + LINE * 4 + 16 + extra + LINE + PAD;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'top';
  ctx.fillStyle = IVORY;
  ctx.font = TITLE_FONT;
  ctx.fillText(text.title, PAD, PAD);
  ctx.font = TEXT_FONT;
  ctx.fillStyle = DIM;
  ctx.fillText(text.position, PAD, PAD + LINE + 8);

  const frames: ComparisonImage['frames'] = [];
  for (let i = 0; i < 2; i++) {
    const s = sides[i];
    const src = document.createElement('canvas');
    src.width = fw[i];
    src.height = fh[i];
    const sctx = src.getContext('2d');
    if (!sctx) return null;
    drawFrame(sctx, s.state, s.room, resolvePresentationVersion(s.recording));
    const x = PAD + (i === 0 ? 0 : fw[0] + GAP);
    // A 1px brass rule around the frame, outside it, so the frame pixels themselves are untouched.
    ctx.fillStyle = BRASS;
    ctx.fillRect(x - 1, top - 1, fw[i] + 2, fh[i] + 2);
    ctx.putImageData(sctx.getImageData(0, 0, fw[i], fh[i]), x, top);
    frames.push({ x, y: top, w: fw[i], h: fh[i] });
    ctx.font = TEXT_FONT;
    text.sides[i].forEach((line, k) => {
      ctx.fillStyle = k === 0 ? IVORY : DIM;
      ctx.fillText(line, x, captionTop + k * LINE, fw[i]);
    });
  }
  ctx.fillStyle = DIM;
  ctx.font = 'italic 15px Georgia, serif';
  if (text.sameData) {
    ctx.fillStyle = IVORY;
    ctx.font = 'bold 15px system-ui, "Segoe UI", sans-serif';
    ctx.fillText(text.sameData, PAD, captionTop + LINE * 4 + 16, width - PAD * 2);
    ctx.fillStyle = DIM;
    ctx.font = 'italic 15px Georgia, serif';
  }
  ctx.fillText(text.footer, PAD, captionTop + LINE * 4 + 16 + extra, width - PAD * 2);
  return { canvas: out, frames, text };
}

// ---- PNG tEXt chunk (Description), so the saved file carries its own caption text ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Insert a tEXt chunk (Latin-1 text; other characters become "?") just before IEND. */
export function withTextChunk(png: Uint8Array, keyword: string, text: string): Uint8Array<ArrayBuffer> {
  const latin = (s: string): number[] => [...s].map((ch) => (ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 63));
  const data = new Uint8Array([...latin(keyword), 0, ...latin(text)]);
  const type = new Uint8Array([0x74, 0x45, 0x58, 0x74]); // "tEXt"
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(type, 4);
  chunk.set(data, 8);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(type, 0);
  crcInput.set(data, 4);
  view.setUint32(8 + data.length, crc32(crcInput));
  const iend = png.length - 12; // IEND is the last, fixed 12-byte chunk
  const out = new Uint8Array(new ArrayBuffer(png.length + chunk.length));
  out.set(png.subarray(0, iend), 0);
  out.set(chunk, iend);
  out.set(png.subarray(iend), iend + chunk.length);
  return out;
}

/** Plain-text form of the captions, for the PNG Description chunk. */
export function comparisonDescription(t: ComparisonText): string {
  return [t.title, t.position, ...t.sides.map((s) => s.join(' | ')), ...(t.sameData ? [t.sameData] : []), t.footer].join('\n');
}

/** Filename from canonical run IDs (or references) and ticks only: no labels, no custom text, no paths. */
export function comparisonFilename(sides: readonly ComparisonSide[]): string {
  // 48 fits a UUID with the importer's "-impN" suffix (up to 4 digits), so rekeyed copies keep distinct names.
  const part = (s: ComparisonSide): string => `${exportIdentity(s.recording).fileRef.replace(/[^A-Za-z0-9-]/g, '').slice(0, 48)}-t${s.state.tick}`;
  return `poltergeist-comparison-${part(sides[0])}-${part(sides[1])}.png`;
}

/** Compose, encode, add the Description chunk and start a local download. Resolves with what was saved. */
export async function saveComparisonImage(
  sides: readonly ComparisonSide[],
  position: { x: number; y: number },
  sameData = false,
): Promise<{ ok: true; filename: string; bytes: number } | { ok: false; message: string }> {
  const img = composeComparison(sides, position, sameData);
  if (!img) return { ok: false, message: 'I can’t draw this image here. Try another browser.' };
  return downloadComparisonCanvas(img.canvas, comparisonFilename(sides), comparisonDescription(img.text));
}

export async function downloadComparisonCanvas(canvas: HTMLCanvasElement, filename: string, description: string):
  Promise<{ ok: true; filename: string; bytes: number } | { ok: false; message: string }> {
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return { ok: false, message: 'No PNG. Retry Save comparison image.' };
  const png = withTextChunk(new Uint8Array(await blob.arrayBuffer()), 'Description', description);
  const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { ok: true, filename, bytes: png.length };
}
