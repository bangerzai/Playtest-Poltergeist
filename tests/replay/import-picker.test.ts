import html from '../../index.html?raw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RecordingStore,
  bundledFixtures,
  buildFixtureRecording,
  serialize,
  type Recording,
  type StorageLike,
} from '../../src/recording';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

// jsdom has no canvas; the viewer skips drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

let handle: ViewerHandle | null = null;
let host: HTMLElement | null = null;
let storage: FakeStorage;
let store: RecordingStore;

function open(): ViewerHandle {
  host?.remove();
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({
    container: host,
    recording: buildFixtureRecording(),
    others: (() => {
      const l = store.list();
      return l.ok ? l.value : [];
    })(),
    store,
    onPlayAgain: () => {},
    reducedMotion: true,
  });
  return handle;
}

function setup(): ViewerHandle {
  storage = new FakeStorage();
  store = new RecordingStore(storage);
  return open();
}

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
  host = null;
});

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const optionValues = (): string[] => [...byId<HTMLSelectElement>('viewer-run').options].map((o) => o.value);
const optionText = (id: string): string =>
  [...byId<HTMLSelectElement>('viewer-run').options].find((o) => o.value === id)?.textContent ?? '';

async function pick(text: string | null): Promise<void> {
  const input = byId<HTMLInputElement>('viewer-import-file');
  const files = text === null ? [] : [new File([text], 'rec.json', { type: 'application/json' })];
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
  await new Promise((r) => setTimeout(r, 30));
}

const withRec = (patch: Partial<Recording>): string => serialize({ ...buildFixtureRecording(), ...patch } as Recording);
const stored = (): string | undefined => storage.data.get('poltergeist.recordings.v1');

describe('import control', () => {
  it('exists only in the viewer, not in the game page', () => {
    expect(html).not.toMatch(/type=["']?file/i);
    expect(html).not.toMatch(/viewer-import|Import a recording/i);
    setup();
    expect(byId('viewer-import').textContent).toBe('Import a recording (JSON)');
    const input = byId<HTMLInputElement>('viewer-import-file');
    expect(input.type).toBe('file');
    expect(input.accept).toBe('application/json,.json');
    expect(input.tabIndex).toBe(-1);
    // Files moved out of the opening path (own-replay layout, 0506Z+): Import lives in "Files and run details".
    expect(byId('viewer-region-files').contains(byId('viewer-import'))).toBe(true);
    expect(byId('viewer-import-status').getAttribute('aria-live')).toBeNull();
    expect(byId('viewer-import-note').textContent).toBe(
      'Importing a recording is not consent to use it in a public demo.',
    );
  });

  it('button activation opens the file picker', () => {
    setup();
    const spy = vi.spyOn(byId<HTMLInputElement>('viewer-import-file'), 'click');
    const btn = byId<HTMLButtonElement>('viewer-import');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.type).toBe('button');
    btn.focus();
    // A native button turns Enter and Space into a click; the click handler is what opens the picker.
    btn.click();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('import outcomes', () => {
  it('adds a valid recording, announces once and leaves the current replay alone', async () => {
    const v = setup();
    v.update({ ...v.state(), tick: 7 });
    const before = optionValues();
    const selected = byId<HTMLSelectElement>('viewer-run').value;
    const count = v.announcer.count;
    await pick(withRec({ runId: 'human-1', runLabel: 'Alice run', origin: 'human' }));

    const status = byId('viewer-import-status').textContent ?? '';
    expect(status).toBe('Imported Alice run (unverified self-play) as human-1. Select it in the run list.');
    expect(v.announcer.count).toBe(count + 1);
    expect(v.announcer.messages.at(-1)).toBe(status);
    expect(optionValues()).toEqual([...before, 'human-1']);
    expect(optionText('human-1')).toContain('origin: unverified self-play');
    expect(byId<HTMLSelectElement>('viewer-run').value).toBe(selected);
    expect(v.state().tick).toBe(7);
    expect(document.activeElement).toBe(byId('viewer-import'));
    expect(byId<HTMLInputElement>('viewer-import-file').value).toBe('');
    expect(stored()).toContain('human-1');
    expect(v.selectRun('human-1')).toBe(true);
    expect(v.recording().origin).toBe('human');
  });

  it('keeps everything unchanged on invalid JSON, a failing field, an unsupported version or an empty file', async () => {
    const v = setup();
    await pick(withRec({ runId: 'keep-1' }));
    v.update({ ...v.state(), tick: 5 });
    const savedBefore = stored();
    const options = optionValues();
    const bad = JSON.parse(withRec({ runId: 'bad-1' }));
    bad.ticks[2].position = 'nowhere';
    const future = JSON.parse(withRec({ runId: 'bad-2' }));
    future.schemaVersion = 99;
    for (const text of ['{broken', JSON.stringify(bad), JSON.stringify(future), '']) {
      const count = v.announcer.count;
      byId('viewer-run').focus();
      await pick(text);
      expect(byId('viewer-import-status').textContent).toMatch(text ? /^Bring me a valid JSON run \(.+\)\.$/ : /^Empty file\. Bring me a saved JSON run\.$/);
      expect(v.announcer.count).toBe(count + 1);
      expect(stored()).toBe(savedBefore);
      expect(optionValues()).toEqual(options);
      expect(v.state().tick).toBe(5);
      expect(document.activeElement).toBe(byId('viewer-import'));
    }
    await pick(JSON.stringify(bad));
    expect(byId('viewer-import-status').textContent).toContain('ticks[2].position');
  });

  it('does nothing but return focus when no file is chosen', async () => {
    const v = setup();
    const count = v.announcer.count;
    byId('viewer-run').focus();
    await pick(null);
    expect(v.announcer.count).toBe(count);
    expect(byId('viewer-import-status').textContent).toBe('');
    expect(stored()).toBeUndefined();
    expect(document.activeElement).toBe(byId('viewer-import'));
  });

  it('gives a recording that uses a bundled example id a distinct local id, kept after reopening', async () => {
    const v = setup();
    const bundledId = bundledFixtures[0].runId;
    await pick(withRec({ runId: bundledId }));
    expect(byId('viewer-import-status').textContent).toContain(`as ${bundledId}-imp2.`);
    expect(byId('viewer-import-status').textContent).toContain('new local ID');
    expect(optionValues()).toContain(bundledId);
    expect(optionValues()).toContain(`${bundledId}-imp2`);
    expect(v.selectRun(`${bundledId}-imp2`)).toBe(true);
    expect(v.selectRun(bundledId)).toBe(true);

    open();
    expect(optionValues()).toContain(bundledId);
    expect(optionValues()).toContain(`${bundledId}-imp2`);
    expect(handle!.selectRun(`${bundledId}-imp2`)).toBe(true);
    expect(handle!.recording().runId).toBe(`${bundledId}-imp2`);
  });

  it('assigns -imp ids when the id is already stored, including a second import of the same file', async () => {
    setup();
    const text = withRec({ runId: 'dup-1' });
    await pick(text);
    await pick(text);
    expect(optionValues()).toContain('dup-1');
    expect(optionValues()).toContain('dup-1-imp2');
    expect(byId('viewer-import-status').textContent).toContain('as dup-1-imp2.');
  });

  it('stores an unknown room revision, shows the unavailable state and disables it for comparison', async () => {
    const v = setup();
    await pick(withRec({ runId: 'room-b', roomRevision: 'B' }));
    expect(byId('viewer-import-status').textContent).toContain('To play it, use a build with room revision B.');
    expect(stored()).toContain('room-b');
    v.selectRun('room-b');
    expect(byId('viewer-unavailable').textContent).toContain('"B"');
    expect(byId<HTMLButtonElement>('viewer-compare').disabled).toBe(true);
    const exportBtn = [...document.querySelectorAll('#viewer-region-files button')].find((b) =>
      /Export run as JSON/.test(b.textContent ?? ''),
    ) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(false);

    v.selectRun(bundledFixtures[0].runId);
    byId<HTMLButtonElement>('viewer-compare').click();
    const opt = [...byId<HTMLSelectElement>('viewer-second-run').options].find((o) => o.value === 'room-b');
    expect(opt?.disabled).toBe(true);
  });
});
