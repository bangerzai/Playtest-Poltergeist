import type {Capture, CaptureInput, ReportTrack} from "../../src/capture/format";
import type {FullReport} from "../../src/capture/reported";

export const BASIS: string;
export const NEARBY_MS: number;
export const CAPTURE_SCREEN: string;
export const MAX_CAPTURE_FILE: number;

export interface LoadedCapture {
  name: string;
  capture: Capture;
}
export interface MarkRef {
  label: string;
  occurrence: number;
}
export interface MomentSelector {
  mark?: string | null;
  occurrence?: number;
  t?: number | null;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Thing {
  name: string;
  space: "world" | "screen";
  state: string;
  text: string;
  sentence: string;
  timing: string | null;
  waitsFor: FullReport | null;
  untilFullMs: number | null;
  gaps: {direction: string; distance: string}[] | null;
  onScreen: number | null;
  visible: number | null;
  covered: number | null;
}
export interface MissingThing {
  state: "not reported";
  sentence: string;
}

export interface CaptureDescription {
  capture: string;
  game: string;
  build: string;
  version: 1 | 2;
  startedAt: string;
  lengthMs: number;
  length: string;
  size: {width: number; height: number};
  frames: number;
  fps: number;
  summary: string;
  inputs: {total: number; byKind: Record<string, number>};
  marks: {label: string; t: number; time: string; occurrence: number}[];
  tracks: {name: string; space: "world" | "screen"; samples: number; trail: boolean; reportsCover: boolean}[];
  camera: {reported: boolean; samples: number};
  world: {unit: string; reported: boolean; yUp: boolean};
  basis: string;
}

export interface CaptureMomentResult {
  capture: string;
  game: string;
  build: string;
  t: number;
  time: string;
  mark: MarkRef | null;
  frame: number;
  frames: number;
  position: string;
  inputsNearby: {windowMs: number; count: number; of: number; inputs: CaptureInput[]};
  camera: Rect | null;
  things: Thing[];
  basis: string;
}

export interface ComparisonSide {
  capture: string;
  build: string;
  t: number;
  time: string;
  frame: number;
  frames: number;
  position: string;
}
export interface CaptureComparison {
  a: ComparisonSide;
  b: ComparisonSide;
  match: {sentence: string; anchor: MarkRef | null; offsetMs: number; ended: boolean};
  things: {name: string; a: Thing | MissingThing; b: Thing | MissingThing}[];
  basis: string;
}

export interface CaptureFrameResult {
  info: {
    capture: string;
    version: 1 | 2;
    t: number;
    time: string;
    mark: MarkRef | null;
    frame: number;
    frames: number;
    position: string;
    basis: string;
    message?: string;
  };
  image?: {mimeType: "image/jpeg"; data: string};
}

export function loadCapture(root: string, relativePath: string): Promise<LoadedCapture>;
export function resolveMoment(capture: Capture, selector?: MomentSelector): {t: number; mark: MarkRef | null};
export function thingAt(capture: Capture, track: ReportTrack, t: number): Thing;
export function describeCaptureFile(name: string, capture: Capture): CaptureDescription;
export function captureMoment(name: string, capture: Capture, selector: MomentSelector): CaptureMomentResult;
export function compareCaptures(a: LoadedCapture, b: LoadedCapture, selector: MomentSelector): CaptureComparison;
export function captureFrame(name: string, capture: Capture, selector: MomentSelector): CaptureFrameResult;
