export interface Scheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export const defaultScheduler: Scheduler = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
};

export interface PlaybackTimer {
  start(): void;
  stop(): void;
  readonly running: boolean;
}

/**
 * Calls `onTick` every 1/tickRate seconds while started. `onTick` returns false when
 * playback has stopped (final tick or pause), which also stops the timer.
 */
export function createPlaybackTimer(
  tickRate: number,
  onTick: () => boolean,
  scheduler: Scheduler = defaultScheduler,
): PlaybackTimer {
  let handle: unknown = null;
  const stop = (): void => {
    if (handle !== null) {
      scheduler.clearInterval(handle);
      handle = null;
    }
  };
  return {
    start() {
      if (handle !== null) return;
      handle = scheduler.setInterval(() => {
        if (!onTick()) stop();
      }, 1000 / tickRate);
    },
    stop,
    get running() {
      return handle !== null;
    },
  };
}
