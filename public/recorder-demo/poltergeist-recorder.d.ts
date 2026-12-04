export declare const CAPTURE_FORMAT: 'poltergeist-capture';
export declare const CAPTURE_VERSION: 1;

interface CaptureBase {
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
  mark(label: string): void;
  file(): Promise<{ name: string; blob: Blob }>;
  readonly recording: boolean;
  readonly error: string | null;
  /** Set while every frame so far has been empty or black; cleared once a picture is seen. Recording carries on. */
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
