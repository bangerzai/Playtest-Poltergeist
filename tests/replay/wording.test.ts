import { afterEach, describe, expect, it } from 'vitest';
import { RecordingStore, buildFixtureRecording, type StorageLike } from '../../src/recording';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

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

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
  host = null;
});

const text = (id: string): string => document.getElementById(id)!.textContent ?? '';
const describedBy = (el: Element): string[] => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);

describe('viewer export and import wording', () => {
  it('shows hints tied to the buttons by aria-describedby, names unchanged', () => {
    host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({
      container: host,
      recording: buildFixtureRecording(),
      store: new RecordingStore(new FakeStorage()),
      onPlayAgain: () => {},
      reducedMotion: true,
    });
    const exportBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Export run as JSON')!;
    const importBtn = document.getElementById('viewer-import')!;
    expect(importBtn.textContent).toBe('Import a recording (JSON)');

    expect(text('viewer-export-hint')).toBe("Downloads the selected replay's recording as a JSON file.");
    expect(text('viewer-import-hint')).toBe('Adds a recording to this browser only. Your current replay stays open.');
    expect(text('viewer-import-note')).toBe('Importing a recording is not consent to use it in a public demo.');

    expect(describedBy(exportBtn)).toEqual(['viewer-export-hint']);
    expect(describedBy(importBtn)).toEqual(['viewer-import-hint', 'viewer-import-note']);

    for (const id of ['viewer-export-hint', 'viewer-import-hint']) {
      const h = document.getElementById(id)!;
      expect(h.getAttribute('aria-live')).toBeNull();
      expect(h.getAttribute('role')).toBeNull();
      expect(h.hidden).toBe(false);
    }
  });
});
