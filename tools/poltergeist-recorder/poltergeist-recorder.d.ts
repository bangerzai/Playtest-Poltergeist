/** Types for poltergeist-recorder.js. Format: poltergeist-capture version 1 (see README.md). */
export declare const CAPTURE_FORMAT: 'poltergeist-capture';
export declare const CAPTURE_VERSION: 1;

export interface PoltergeistCapture {
  format: 'poltergeist-capture';
  version: 1;
  game: string;
  build: string;
  startedAt: string;
  size: { width: number; height: number };
  fps: number;
  frames: { t: number; image: string }[];
  inputs: { t: number; kind: string; x?: number; y?: number; key?: string }[];
  marks: { t: number; label: string }[];
}

export interface RecorderStop {
  /** 'stopped' after stop(), 'time limit' after maxSeconds, 'error' when the canvas could not be read. */
  reason: 'stopped' | 'time limit' | 'error';
  error: string | null;
  capture: PoltergeistCapture;
}

export interface RecorderOptions {
  game?: string;
  build?: string;
  fps?: number;
  maxSeconds?: number;
  maxWidth?: number;
  quality?: number;
  /** Where key events are heard. Default: the canvas, which then needs focus (give it tabindex="0"). */
  keyTarget?: EventTarget;
  onStop?: (stop: RecorderStop) => void;
}

export interface Recorder {
  start(): void;
  stop(): PoltergeistCapture;
  mark(label: string): void;
  capture(): PoltergeistCapture;
  /** Downloads the capture and returns the file name. */
  save(filename?: string): string;
  readonly recording: boolean;
  readonly error: string | null;
}

export declare function createRecorder(canvas: HTMLCanvasElement, options?: RecorderOptions): Recorder;
