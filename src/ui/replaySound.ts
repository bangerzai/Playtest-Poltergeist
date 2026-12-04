/**
 * Replay sound for both replay screens: a sheet of cloth catching air on Play, a reversed tape spool on
 * backward scrubbing, and a warm two-partial bell at a marked frame. The sounds are generated locally by
 * scripts/gen-replay-sounds.mjs (public/sound/replay-*.wav).
 *
 * Nothing plays until the first call after a user interaction (the AudioContext is created or resumed there).
 * Mute is one preference shared by every replay screen and kept across visits. Any missing or rejected audio
 * (no Web Audio, blocked autoplay, failed fetch or decode) is silent: calls simply do nothing.
 */

export interface ReplaySound {
  readonly muted: boolean;
  setMuted(value: boolean): void;
  play(): void;
  rewind(): void;
  mark(): void;
  dispose(): void;
}

type Cue = 'cloth' | 'rewind' | 'bell';

export const REPLAY_SOUND_MUTE_KEY = 'poltergeist.replaySound.muted';

/** Relative levels: the bell rings longest, so it sits lowest; the rewind is a quiet texture. */
const LEVEL: Record<Cue, number> = { cloth: 0.85, rewind: 0.75, bell: 0.55 };
/** Minimum gap before the same cue may start again (repeated scrub input makes one burst, not a stutter). */
const GAP_MS: Record<Cue, number> = { cloth: 180, rewind: 380, bell: 450 };
const FILE: Record<Cue, string> = { cloth: 'replay-cloth.wav', rewind: 'replay-rewind.wav', bell: 'replay-bell.wav' };

function readMuted(): boolean {
  try {
    return globalThis.localStorage?.getItem(REPLAY_SOUND_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(value: boolean): void {
  try {
    globalThis.localStorage?.setItem(REPLAY_SOUND_MUTE_KEY, value ? '1' : '0');
  } catch {
    /* storage unavailable: the choice lasts for this screen only */
  }
}

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  const g = globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function createReplaySound(): ReplaySound {
  let muted = readMuted();
  let disposed = false;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let failed = false;
  const buffers = new Map<Cue, Promise<AudioBuffer | null>>();
  const active = new Set<AudioBufferSourceNode>();
  const lastStart: Record<Cue, number> = { cloth: -Infinity, rewind: -Infinity, bell: -Infinity };

  /** Create (or reuse) the context. Called only from a cue, i.e. from the screen's own input handler. */
  function context(): AudioContext | null {
    if (failed || disposed) return null;
    if (ctx) return ctx;
    const Ctor = audioContextCtor();
    if (!Ctor) {
      failed = true;
      return null;
    }
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
      return ctx;
    } catch {
      failed = true;
      ctx = null;
      master = null;
      return null;
    }
  }

  function load(cue: Cue, c: AudioContext): Promise<AudioBuffer | null> {
    let p = buffers.get(cue);
    if (!p) {
      p = (async () => {
        try {
          const res = await fetch(import.meta.env.BASE_URL + 'sound/' + FILE[cue]);
          if (!res.ok) return null;
          const data = await res.arrayBuffer();
          // Promise form, with the callback form as a fallback for older engines.
          return await new Promise<AudioBuffer | null>((resolve) => {
            try {
              const r = c.decodeAudioData(data, (b) => resolve(b), () => resolve(null));
              if (r && typeof (r as Promise<AudioBuffer>).then === 'function') (r as Promise<AudioBuffer>).then(resolve, () => resolve(null));
            } catch {
              resolve(null);
            }
          });
        } catch {
          return null;
        }
      })();
      buffers.set(cue, p);
    }
    return p;
  }

  function stopAll(): void {
    for (const s of active) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      try {
        s.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    active.clear();
  }

  function cue(which: Cue): void {
    if (muted || disposed) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastStart[which] < GAP_MS[which]) return;
    // One rewind at a time: while one is still sounding, further scrub input adds nothing.
    if (which === 'rewind' && [...active].some((s) => (s as AudioBufferSourceNode & { __cue?: Cue }).__cue === 'rewind')) return;
    const c = context();
    if (!c || !master) return;
    lastStart[which] = now;
    if (c.state === 'suspended') c.resume().catch(() => undefined);
    void load(which, c).then((buffer) => {
      if (!buffer || muted || disposed || !master || !ctx) return;
      try {
        const src = ctx.createBufferSource() as AudioBufferSourceNode & { __cue?: Cue };
        src.__cue = which;
        src.buffer = buffer;
        const g = ctx.createGain();
        g.gain.value = LEVEL[which];
        src.connect(g);
        g.connect(master);
        src.onended = () => {
          active.delete(src);
          try {
            g.disconnect();
          } catch {
            /* fine */
          }
        };
        active.add(src);
        src.start();
      } catch {
        /* audio refused: stay silent */
      }
    });
  }

  // Keep the shared preference in step when another tab or replay screen changes it.
  const onStorage = (e: StorageEvent): void => {
    if (e.key !== REPLAY_SOUND_MUTE_KEY) return;
    const next = e.newValue === '1';
    if (next !== muted) apply(next, false);
  };
  try {
    globalThis.addEventListener?.('storage', onStorage);
  } catch {
    /* no window events */
  }

  function apply(value: boolean, persist: boolean): void {
    muted = value;
    if (persist) writeMuted(value);
    if (master && ctx) {
      try {
        // Mute cuts at once: drop the master gain now and stop anything sounding.
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(value ? 0 : 1, ctx.currentTime);
      } catch {
        master.gain.value = value ? 0 : 1;
      }
    }
    if (value) stopAll();
  }

  return {
    get muted() {
      return muted;
    },
    setMuted(value: boolean) {
      if (disposed) return;
      apply(!!value, true);
    },
    play() {
      cue('cloth');
    },
    rewind() {
      cue('rewind');
    },
    mark() {
      cue('bell');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopAll();
      try {
        globalThis.removeEventListener?.('storage', onStorage);
      } catch {
        /* fine */
      }
      const c = ctx;
      ctx = null;
      master = null;
      buffers.clear();
      if (c) c.close().catch(() => undefined);
    },
  };
}
