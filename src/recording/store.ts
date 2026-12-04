import { roomRevisions } from '../sim/room';
import { parse, serialize, type RecordingError, type Result } from './validate';
import type { Recording } from './types';

/** The subset of the Web Storage API the store uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type StoreError =
  | { kind: 'storage-unavailable'; message: string }
  | { kind: 'save-failed'; message: string }
  | { kind: 'corrupt-store'; message: string }
  | { kind: 'duplicate-run-id'; runId: string; message: string }
  | { kind: 'not-found'; runId: string; message: string };

export const STORE_KEY = 'poltergeist.recordings.v1';

function reason(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Req 10: playback needs the recording's own room revision in this build. */
export function isPlaybackAvailable(rec: Pick<Recording, 'roomRevision'>): boolean {
  return Object.prototype.hasOwnProperty.call(roomRevisions, rec.roomRevision);
}

/** Message naming the missing room revision, or null when playback is available. */
export function playbackUnavailableMessage(rec: Pick<Recording, 'roomRevision'>): string | null {
  return isPlaybackAvailable(rec)
    ? null
    : `I can’t play this run here. Open it in a build with room revision "${rec.roomRevision}".`;
}

/**
 * Recordings kept on the device (Req 7.1). Nothing is sent anywhere.
 * No method throws; failures come back as results so the UI can offer export.
 */
export class RecordingStore {
  constructor(private readonly storage: StorageLike | null) {}

  /** Uses window.localStorage when the browser allows access to it. */
  static browser(): RecordingStore {
    try {
      return new RecordingStore(globalThis.localStorage ?? null);
    } catch {
      return new RecordingStore(null);
    }
  }

  private read(): Result<Recording[], StoreError> {
    if (!this.storage) {
      return { ok: false, error: { kind: 'storage-unavailable', message: 'local storage is not available' } };
    }
    let raw: string | null;
    try {
      raw = this.storage.getItem(STORE_KEY);
    } catch (e) {
      return { ok: false, error: { kind: 'storage-unavailable', message: `cannot read local storage: ${reason(e)}` } };
    }
    if (raw === null) return { ok: true, value: [] };
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, error: { kind: 'corrupt-store', message: `stored recordings are not valid JSON: ${reason(e)}` } };
    }
    if (!Array.isArray(data)) {
      return { ok: false, error: { kind: 'corrupt-store', message: 'stored recordings are not a list' } };
    }
    const out: Recording[] = [];
    for (let i = 0; i < data.length; i++) {
      const r = parse(JSON.stringify(data[i]));
      if (!r.ok) {
        return { ok: false, error: { kind: 'corrupt-store', message: `stored recording ${i}: ${r.error.message}` } };
      }
      out.push(r.value);
    }
    return { ok: true, value: out };
  }

  list(): Result<Recording[], StoreError> {
    return this.read();
  }

  get(runId: string): Result<Recording, StoreError> {
    const all = this.read();
    if (!all.ok) return all;
    const found = all.value.find((r) => r.runId === runId);
    if (!found) return { ok: false, error: { kind: 'not-found', runId, message: `no recording with run ID ${runId}` } };
    return { ok: true, value: found };
  }

  /** Run IDs already in the store, for a Recorder that must pick a different one (Req 2.1). */
  runIds(): Result<string[], StoreError> {
    const all = this.read();
    return all.ok ? { ok: true, value: all.value.map((r) => r.runId) } : all;
  }

  /** Append a recording. On any failure the stored list is left as it was. */
  save(rec: Recording): Result<Recording, StoreError> {
    const all = this.read();
    if (!all.ok) return all;
    if (all.value.some((r) => r.runId === rec.runId)) {
      return {
        ok: false,
        error: { kind: 'duplicate-run-id', runId: rec.runId, message: `run ID ${rec.runId} is already in the store` },
      };
    }
    try {
      // `storage` is non-null here because read() succeeded.
      this.storage!.setItem(STORE_KEY, `[${[...all.value, rec].map(serialize).join(',')}]`);
    } catch (e) {
      return { ok: false, error: { kind: 'save-failed', message: `saving failed: ${reason(e)}` } };
    }
    return { ok: true, value: rec };
  }
}

// ---- Export (Req 6.9, 6.11, 7.2) ----

export type ExportError = { kind: 'export-failed'; message: string };

export interface ExportEnv {
  document: Pick<Document, 'createElement' | 'body'>;
  url: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
}

export function exportFilename(rec: Pick<Recording, 'runId'>): string {
  return `poltergeist-${rec.runId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`;
}

/**
 * Build the whole JSON text first, then hand it to the browser as one Blob download.
 * If anything fails before the click, no download starts, so no partial file exists.
 */
export function exportRecording(
  rec: Recording,
  env: ExportEnv = { document: globalThis.document, url: globalThis.URL },
): Result<{ filename: string; bytes: number }, ExportError> {
  let objectUrl: string | null = null;
  try {
    const text = serialize(rec);
    const filename = exportFilename(rec);
    const blob = new Blob([text], { type: 'application/json' });
    objectUrl = env.url.createObjectURL(blob);
    const a = env.document.createElement('a') as HTMLAnchorElement;
    a.href = objectUrl;
    a.download = filename;
    env.document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true, value: { filename, bytes: blob.size } };
  } catch (e) {
    return { ok: false, error: { kind: 'export-failed', message: `I couldn’t export it (${reason(e)}). Retry Export run as JSON.` } };
  } finally {
    if (objectUrl !== null) {
      const u = objectUrl;
      // Revoke after the click has been handled.
      setTimeout(() => {
        try {
          env.url.revokeObjectURL(u);
        } catch {
          /* nothing to clean up */
        }
      }, 0);
    }
  }
}

// ---- Import (Req 6.10, 7.3 to 7.6) ----

export type ImportError = RecordingError | StoreError;

export interface ImportOutcome {
  recording: Recording;
  playbackAvailable: boolean;
  /** Names the declared room revision when playback is unavailable. */
  message: string | null;
  /** True when the file's run ID was already in the store and a new one was assigned. */
  runIdReassigned: boolean;
}

function freshRunId(taken: ReadonlySet<string>, base: string): string {
  for (let n = 2; ; n++) {
    const id = `${base.slice(0, 55)}-imp${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * Parse and validate JSON text, then store it. Rejections store nothing.
 * A valid recording with an unknown room revision is stored unchanged and flagged.
 */
export function importRecording(
  store: RecordingStore,
  text: string,
  /** Run IDs that are not in the store but must stay unique, such as bundled examples. */
  reservedIds: readonly string[] = [],
): Result<ImportOutcome, ImportError> {
  const parsed = parse(text);
  if (!parsed.ok) return parsed;
  let recording = parsed.value;

  const ids = store.runIds();
  if (!ids.ok) return ids;
  const taken = new Set([...ids.value, ...reservedIds]);
  const reassigned = taken.has(recording.runId);
  if (reassigned) recording = { ...recording, runId: freshRunId(taken, recording.runId) };

  const saved = store.save(recording);
  if (!saved.ok) return saved;
  return {
    ok: true,
    value: {
      recording,
      playbackAvailable: isPlaybackAvailable(recording),
      message: playbackUnavailableMessage(recording),
      runIdReassigned: reassigned,
    },
  };
}
