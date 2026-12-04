export declare const CAPTURE_FORMAT: 'poltergeist-capture';
export declare const CAPTURE_VERSION: 1;

export interface ReportRect { x: number; y: number; width: number; height: number }
export interface ReportWorld { unit: string; yUp: boolean }
export interface CameraSample extends ReportRect { t: number }
export interface PositionSample extends CameraSample {
  /** Reported share of the on-screen area hidden by cover, from 0 to 1. Absent when unknown. */
  covered?: number;
}
export type TrackSample = PositionSample | { t: number; gone: true };
export interface ReportTrack { name: string; space: 'world' | 'screen'; trail?: boolean; samples: TrackSample[] }

interface CaptureBase {
  world?: ReportWorld;
  camera?: CameraSample[];
  tracks?: ReportTrack[];
  format: 'poltergeist-capture';
  game: string;
  build: string;
  startedAt: string;
  size: { width: number; height: number };
  fps: number;
  inputs: { t: number; kind: string; x?: number; y?: number; key?: string }[];
  marks: { t: number; label: string }[];
}

export interface FramesCapture extends CaptureBase {
  version: 1;
  frames: { t: number; image: string }[];
}
export interface VideoCapture extends CaptureBase {
  version: 2;
  video: { file: 'video.webm' | 'video.mp4'; mimeType: string; codeRows: 8; codeBits: 20 };
  frames: { t: number }[];
}
export type PoltergeistCapture = FramesCapture | VideoCapture;

export interface RecorderStop {
  reason: 'stopped' | 'time limit' | 'error';
  error: string | null;
  capture: PoltergeistCapture;
}
export interface RecorderOptions {
  mode?: 'auto' | 'frames' | 'video';
  game?: string;
  build?: string;
  fps?: number;
  maxSeconds?: number;
  maxWidth?: number;
  quality?: number;
  videoBitsPerSecond?: number;
  /**
   * Video mode. True when the game's canvas has see-through parts, so the picture is wiped before each draw.
   * Left out, the recorder decides from the first picture it sees.
   */
  transparent?: boolean;
  keyTarget?: EventTarget;
  onStop?: (stop: RecorderStop) => void;
}

interface RecorderBase {
  start(): void;
  frame(): void;
  world(value: ReportWorld): void;
  camera(value: ReportRect): void;
  /** Omit covered for a position-only report. Pass 0 or false for clear, 1 or true for fully covered. */
  track(name: string, rect: ReportRect | { screen: ReportRect }, options?: { trail?: boolean; covered?: number | boolean }): void;
  untrack(name: string): void;
  mark(label: string): void;
  file(): Promise<{ name: string; blob: Blob }>;
  readonly recording: boolean;
  readonly error: string | null;
  /** Empty pictures or the reported-sample limit. Recording carries on. */
  readonly warning: string | null;
}
export interface FramesRecorder extends RecorderBase {
  readonly mode: 'frames';
  capture(): FramesCapture;
  stop(): FramesCapture;
  save(filename?: string): string;
}
export interface VideoRecorder extends RecorderBase {
  readonly mode: 'video';
  capture(): VideoCapture;
  stop(): Promise<VideoCapture>;
  save(filename?: string): Promise<string>;
}
export type Recorder = FramesRecorder | VideoRecorder;
export declare function createRecorder(canvas: HTMLCanvasElement, options: RecorderOptions & { mode: 'frames' }): FramesRecorder;
export declare function createRecorder(canvas: HTMLCanvasElement, options: RecorderOptions & { mode: 'video' }): VideoRecorder;
export declare function createRecorder(canvas: HTMLCanvasElement, options?: RecorderOptions): Recorder;
export declare function paintFrameCode(ctx: CanvasRenderingContext2D, width: number, height: number, index: number): void;
export declare function crc32(bytes: Uint8Array, previous?: number): number;
export declare function captureZip(capture: VideoCapture, chunks: readonly Blob[]): Promise<Blob>;
