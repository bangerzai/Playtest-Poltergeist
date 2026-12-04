import { describe, expect, it } from 'vitest';
import {
  RecordingStore,
  STORE_KEY,
  buildFixtureRecording,
  exportRecording,
  fixtureRecording,
  importRecording,
  serialize,
  validate,
  type StorageLike,
} from '../../src/recording';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  failWrites = false;
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
}

describe('RecordingStore', () => {
  it('round-trips save, list and get', () => {
    const store = new RecordingStore(new FakeStorage());
    const rec = buildFixtureRecording();
    expect(store.save(rec).ok).toBe(true);
    const listed = store.list();
    expect(listed.ok && listed.value).toEqual([rec]);
    const got = store.get(rec.runId);
    expect(got.ok && got.value).toEqual(rec);
  });

  it('refuses a duplicate run ID and keeps the store as it was', () => {
    const s = new FakeStorage();
    const store = new RecordingStore(s);
    const rec = buildFixtureRecording();
    store.save(rec);
    const before = s.data.get(STORE_KEY);
    const r = store.save(rec);
    expect(!r.ok && r.error.kind).toBe('duplicate-run-id');
    expect(s.data.get(STORE_KEY)).toBe(before);
  });

  it('returns a result, not an exception, when the write fails', () => {
    const s = new FakeStorage();
    s.failWrites = true;
    const r = new RecordingStore(s).save(buildFixtureRecording());
    expect(!r.ok && r.error.kind).toBe('save-failed');
    expect(!r.ok && r.error.message).toContain('QuotaExceededError');
    expect(s.data.size).toBe(0);
  });

  it('returns a result when storage is missing or corrupt', () => {
    const none = new RecordingStore(null).list();
    expect(!none.ok && none.error.kind).toBe('storage-unavailable');
    const s = new FakeStorage();
    s.data.set(STORE_KEY, '{nope');
    const bad = new RecordingStore(s).list();
    expect(!bad.ok && bad.error.kind).toBe('corrupt-store');
  });
});

describe('importRecording', () => {
  it('rejects invalid input and leaves the store unchanged', () => {
    const s = new FakeStorage();
    const store = new RecordingStore(s);
    store.save(buildFixtureRecording());
    const before = s.data.get(STORE_KEY);

    const notJson = importRecording(store, '{broken');
    expect(!notJson.ok && notJson.error.kind).toBe('invalid-json');

    const badField = JSON.parse(serialize(buildFixtureRecording()));
    badField.tickRate = 0;
    const r1 = importRecording(store, JSON.stringify(badField));
    expect(!r1.ok && r1.error.kind === 'invalid-field' && r1.error.field).toBe('tickRate');

    const future = { ...badField, schemaVersion: 2 };
    const r2 = importRecording(store, JSON.stringify(future));
    expect(!r2.ok && r2.error.kind).toBe('unsupported-version');

    expect(s.data.get(STORE_KEY)).toBe(before);
  });

  it('stores a recording with an unknown room revision and flags playback unavailable', () => {
    const store = new RecordingStore(new FakeStorage());
    const rec = { ...buildFixtureRecording(), runId: 'other-room', roomRevision: 'Z' };
    const r = importRecording(store, serialize(rec));
    expect(r.ok && r.value.playbackAvailable).toBe(false);
    expect(r.ok && r.value.message).toContain('"Z"');
    const got = store.get('other-room');
    expect(got.ok && got.value).toEqual(rec);
  });

  it('treats reserved IDs as taken and gives the copy a local ID', () => {
    const store = new RecordingStore(new FakeStorage());
    const rec = buildFixtureRecording();
    const r = importRecording(store, serialize(rec), [rec.runId]);
    expect(r.ok && r.value.runIdReassigned).toBe(true);
    expect(r.ok && r.value.recording.runId).toBe(`${rec.runId}-imp2`);
    const again = importRecording(store, serialize(rec), [rec.runId]);
    expect(again.ok && again.value.recording.runId).toBe(`${rec.runId}-imp3`);
    const all = store.list();
    expect(all.ok && all.value.map((x) => x.runId)).toEqual([`${rec.runId}-imp2`, `${rec.runId}-imp3`]);
  });

  it('assigns a new run ID when the imported ID is already stored', () => {
    const store = new RecordingStore(new FakeStorage());
    store.save(buildFixtureRecording());
    const r = importRecording(store, serialize(buildFixtureRecording()));
    expect(r.ok && r.value.runIdReassigned).toBe(true);
    const all = store.list();
    expect(all.ok && new Set(all.value.map((x) => x.runId)).size).toBe(2);
  });
});

describe('exportRecording', () => {
  it('reports a failure and starts no download when building the file fails', () => {
    let clicked = false;
    const env = {
      document: {
        createElement: () => ({ click: () => (clicked = true), remove: () => {} }),
        body: { appendChild: () => {} },
      },
      url: {
        createObjectURL: () => {
          throw new Error('blob failed');
        },
        revokeObjectURL: () => {},
      },
    } as unknown as Parameters<typeof exportRecording>[1];
    const r = exportRecording(buildFixtureRecording(), env);
    expect(!r.ok && r.error.kind).toBe('export-failed');
    expect(clicked).toBe(false);
  });
});

describe('fixture recording', () => {
  it('validates and is a scripted-fixture', () => {
    expect(validate(fixtureRecording).ok).toBe(true);
    expect(fixtureRecording.origin).toBe('scripted-fixture');
    expect(fixtureRecording.runLabel).toBe('Fixture: door and key');
  });

  it('contains a door change and a key_collected event', () => {
    const opens = fixtureRecording.ticks.map((t) => t.door.open);
    expect(opens[0]).toBe(0);
    expect(Math.max(...opens)).toBeGreaterThan(0);
    const key = fixtureRecording.events.find((e) => e.name === 'key_collected');
    expect(key).toBeDefined();
    expect(fixtureRecording.ticks[key!.tick].keyCollected).toBe(true);
  });

  it('survives serialize and import unchanged', () => {
    const store = new RecordingStore(new FakeStorage());
    const r = importRecording(store, serialize(fixtureRecording));
    expect(r.ok && r.value.recording).toEqual(fixtureRecording);
  });
});
