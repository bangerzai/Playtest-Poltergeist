import {
  EVENT_NAMES,
  MAX_EVENTS,
  ORIGIN_TAGS,
  SUPPORTED_SCHEMA_VERSIONS,
  type Recording,
} from './types';
import { PRESENTATION_VERSIONS } from '../render/version';

export type RecordingError =
  | { kind: 'invalid-json'; message: string }
  | { kind: 'unsupported-version'; declared: unknown; supported: readonly number[]; message: string }
  | { kind: 'invalid-field'; field: string; message: string };

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const KEY_STATES = ['fully drawn', 'partly drawn', 'fully covered', 'outside the viewport'];
const FACINGS = ['up', 'down', 'left', 'right'];

type Obj = Record<string, unknown>;

class Fail extends Error {
  constructor(
    readonly field: string,
    reason: string,
  ) {
    super(`${field}: ${reason}`);
  }
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown, field: string): Obj {
  if (v === undefined) throw new Fail(field, 'required field is missing');
  if (!isObj(v)) throw new Fail(field, 'must be an object');
  return v;
}

/** Req 6.6: only gameplay state is allowed, so any field outside the schema (a name, account id, device id) is rejected. */
function only(o: Obj, field: string, allowed: readonly string[]): void {
  for (const key of Object.keys(o)) {
    if (!allowed.includes(key)) {
      const path = field === '' ? key : `${field}.${key}`;
      throw new Fail(path, 'is not part of the recording schema (recordings hold gameplay state only)');
    }
  }
}

function int(v: unknown, field: string, min: number, max: number): number {
  if (v === undefined) throw new Fail(field, 'required field is missing');
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Fail(field, 'must be an integer');
  if (v < min || v > max) throw new Fail(field, `must be from ${min} to ${max}`);
  return v;
}

function num(v: unknown, field: string): number {
  if (v === undefined) throw new Fail(field, 'required field is missing');
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Fail(field, 'must be a finite number');
  return v;
}

function str(v: unknown, field: string, min: number, max: number): string {
  if (v === undefined) throw new Fail(field, 'required field is missing');
  if (typeof v !== 'string') throw new Fail(field, 'must be a string');
  if (v.length < min || v.length > max) throw new Fail(field, `length must be from ${min} to ${max}`);
  return v;
}

function oneOf(v: unknown, field: string, allowed: readonly string[]): string {
  if (v === undefined) throw new Fail(field, 'required field is missing');
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new Fail(field, `must be one of ${allowed.join(', ')}`);
  }
  return v;
}

function point(v: unknown, field: string): void {
  const o = obj(v, field);
  only(o, field, ['x', 'y']);
  num(o.x, `${field}.x`);
  num(o.y, `${field}.y`);
}

function checkTick(v: unknown, i: number): void {
  const f = `ticks[${i}]`;
  const t = obj(v, f);
  only(t, f, ['tick', 'position', 'facing', 'camera', 'door', 'keyCollected', 'keyDrawingState']);
  if (int(t.tick, `${f}.tick`, 0, Number.MAX_SAFE_INTEGER) !== i) {
    throw new Fail(`${f}.tick`, `must equal its index ${i} (no missing or duplicate ticks)`);
  }
  point(t.position, `${f}.position`);
  oneOf(t.facing, `${f}.facing`, FACINGS);
  point(t.camera, `${f}.camera`);
  const door = obj(t.door, `${f}.door`);
  only(door, `${f}.door`, ['open']);
  int(door.open, `${f}.door.open`, 0, 1000);
  if (t.keyCollected === undefined) throw new Fail(`${f}.keyCollected`, 'required field is missing');
  if (typeof t.keyCollected !== 'boolean') throw new Fail(`${f}.keyCollected`, 'must be a boolean');
  if (t.keyDrawingState === undefined) throw new Fail(`${f}.keyDrawingState`, 'required field is missing');
  if (t.keyCollected) {
    if (t.keyDrawingState !== null) throw new Fail(`${f}.keyDrawingState`, 'must be null when the key is collected');
  } else {
    oneOf(t.keyDrawingState, `${f}.keyDrawingState`, KEY_STATES);
  }
}

function check(data: unknown): void {
  const r = obj(data, 'recording');
  only(r, '', [
    'schemaVersion', 'roomRevision', 'runId', 'runLabel', 'origin',
    'tickRate', 'viewport', 'buildId', 'presentationVersion', 'ticks', 'events',
  ]);
  const pv = r.presentationVersion;
  if (pv !== undefined && (typeof pv !== 'number' || !Number.isInteger(pv) || !PRESENTATION_VERSIONS.includes(pv))) {
    throw new Fail(
      'presentationVersion',
      `declared ${typeof pv === 'string' ? JSON.stringify(pv) : String(pv)}, supported versions are ${PRESENTATION_VERSIONS.join(', ')}`,
    );
  }
  int(r.schemaVersion, 'schemaVersion', 1, 999);
  str(r.roomRevision, 'roomRevision', 1, 64);
  str(r.runId, 'runId', 1, 64);
  str(r.runLabel, 'runLabel', 1, 64);
  oneOf(r.origin, 'origin', ORIGIN_TAGS);
  int(r.tickRate, 'tickRate', 1, 240);
  const vp = obj(r.viewport, 'viewport');
  only(vp, 'viewport', ['width', 'height']);
  int(vp.width, 'viewport.width', 1, 16384);
  int(vp.height, 'viewport.height', 1, 16384);
  if (r.buildId !== undefined) str(r.buildId, 'buildId', 0, 256);

  if (r.ticks === undefined) throw new Fail('ticks', 'required field is missing');
  if (!Array.isArray(r.ticks)) throw new Fail('ticks', 'must be an array');
  if (r.ticks.length === 0) throw new Fail('ticks', 'must contain at least Tick 0');
  r.ticks.forEach((t, i) => checkTick(t, i));
  const finalTick = r.ticks.length - 1;

  if (r.events === undefined) throw new Fail('events', 'required field is missing');
  if (!Array.isArray(r.events)) throw new Fail('events', 'must be an array');
  if (r.events.length > MAX_EVENTS) throw new Fail('events', `must contain at most ${MAX_EVENTS} events`);
  const nextSeq = new Map<number, number>();
  r.events.forEach((v, i) => {
    const f = `events[${i}]`;
    const e = obj(v, f);
    only(e, f, ['name', 'tick', 'seq']);
    oneOf(e.name, `${f}.name`, EVENT_NAMES);
    const tick = int(e.tick, `${f}.tick`, 0, finalTick);
    const seq = int(e.seq, `${f}.seq`, 0, MAX_EVENTS);
    const expected = nextSeq.get(tick) ?? 0;
    if (seq !== expected) throw new Fail(`${f}.seq`, `must be ${expected} (sequence starts at 0 and increases by 1 within a tick)`);
    nextSeq.set(tick, expected + 1);
  });
}

/** Validate unknown data against the Recording_Schema. Reports the first failing field. */
export function validate(data: unknown): Result<Recording, RecordingError> {
  // The schema version is checked first so a future format is reported as unsupported, not as a field error.
  if (isObj(data) && typeof data.schemaVersion === 'number' && Number.isInteger(data.schemaVersion)) {
    const v = data.schemaVersion;
    if (v >= 1 && v <= 999 && !SUPPORTED_SCHEMA_VERSIONS.includes(v)) {
      return {
        ok: false,
        error: {
          kind: 'unsupported-version',
          declared: v,
          supported: SUPPORTED_SCHEMA_VERSIONS,
          message: `schemaVersion: declared ${v}, supported versions are ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}`,
        },
      };
    }
  }
  try {
    check(data);
  } catch (e) {
    if (e instanceof Fail) return { ok: false, error: { kind: 'invalid-field', field: e.field, message: e.message } };
    throw e;
  }
  return { ok: true, value: data as Recording };
}

export function serialize(rec: Recording): string {
  return JSON.stringify(rec);
}

/** Parse JSON text and validate it. Never throws. */
export function parse(text: string): Result<Recording, RecordingError> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: { kind: 'invalid-json', message: `not valid JSON: ${(e as Error).message}` } };
  }
  return validate(data);
}
