/**
 * Judge entrance, secondary path: open a recording for inspection without playing. A JSON file goes through the
 * existing validated importer (bundled fixture IDs reserved), which keeps it in this browser like any import.
 * A recording already on this device opens as it is, with nothing written. Nothing leaves the device.
 */
import { bundledFixtures, importRecording, type Recording, type RecordingStore } from '../recording';
import { emptyRecordingFile, rejectedRecording, unreadableRecordingFile } from './importMessage';
import { ORIGIN_TEXT, runEntryText } from './viewer';

export interface OpenRecordingOptions {
  store: RecordingStore;
  /** Open the ordinary single-recording viewer on this recording. */
  onOpen: (recording: Recording, notice?: string) => void;
  /** Back to the judge entrance. */
  onBack: () => void;
}

export interface OpenRecordingPanel {
  element: HTMLElement;
  /** Show the panel (refreshing the device list) and focus its heading. */
  show(): void;
  hide(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, id: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (text) e.textContent = text;
  return e;
}

function button(id: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', id, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export function buildOpenRecordingPanel(opts: OpenRecordingOptions): OpenRecordingPanel {
  const { store } = opts;
  const section = el('section', 'open-recording');
  section.setAttribute('aria-labelledby', 'open-recording-heading');
  const heading = el('h2', 'open-recording-heading', 'Open a recording');
  heading.tabIndex = -1;
  const back = button('open-recording-back', 'Back to the judge entrance', () => opts.onBack());

  // File: the same hidden-input pattern and wording as the viewer's Import.
  const importBtn = button('open-recording-import', 'Import a recording (JSON)', () => input.click());
  const input = el('input', 'open-recording-file');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.hidden = true;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  const importHint = el('p', 'open-recording-import-hint', 'Adds a recording to this browser only.');
  const consent = el('p', 'open-recording-consent', 'Importing a recording is not consent to use it in a public demo.');
  importBtn.setAttribute('aria-describedby', `${importHint.id} ${consent.id}`);
  // Plain text, not a live region; focus returns to the Import button after each outcome.
  const status = el('p', 'open-recording-status');

  // Device: recordings already saved in this browser.
  const deviceLabel = el('label', '', 'Recordings on this device ');
  const select = el('select', 'open-recording-select');
  deviceLabel.htmlFor = select.id;
  deviceLabel.append(select);
  const openBtn = button('open-recording-open', 'Open selected recording', () => {
    const r = stored.find((x) => x.runId === select.value);
    if (r) opts.onOpen(r);
  });
  const deviceRow = el('div', 'open-recording-device');
  deviceRow.append(deviceLabel, openBtn);
  const emptyNote = el('p', 'open-recording-empty', 'No runs tucked away here. Use Import a recording (JSON).');

  let stored: Recording[] = [];
  const refresh = (): void => {
    const listed = store.list();
    stored = listed.ok ? listed.value : [];
    select.replaceChildren(
      ...stored.map((r) => {
        const o = el('option', '', `${runEntryText(r)}, ${r.ticks.length - 1} ticks`);
        o.value = r.runId;
        return o;
      }),
    );
    deviceRow.hidden = stored.length === 0;
    emptyNote.hidden = stored.length > 0;
    if (!listed.ok) {
      emptyNote.hidden = false;
      emptyNote.textContent = `I can’t read this device’s runs (${listed.error.message}). Try another browser profile.`;
    }
  };

  const finish = (text: string): void => {
    status.textContent = text;
    importBtn.focus();
  };
  input.addEventListener('cancel', () => importBtn.focus());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) {
      importBtn.focus();
      return;
    }
    void (async () => {
      let text: string;
      try {
        text = await file.text();
      } catch (e) {
        input.value = '';
        finish(unreadableRecordingFile(e));
        return;
      }
      input.value = '';
      if (text.trim() === '') {
        finish(emptyRecordingFile);
        return;
      }
      const result = importRecording(store, text, bundledFixtures.map((r) => r.runId));
      if (!result.ok) {
        finish(rejectedRecording(result.error));
        return;
      }
      status.textContent = '';
      // Same wording as the viewer's own Import when the importer gave the copy a new local ID (requirement 7.13).
      const r = result.value;
      const notice = r.runIdReassigned
        ? `Imported ${r.recording.runLabel} (${ORIGIN_TEXT[r.recording.origin] ?? String(r.recording.origin)}) as ${r.recording.runId}. The file's run ID was already in use, so it has a new local ID.`
        : undefined;
      opts.onOpen(r.recording, notice); // the viewer states any playback limitation itself
    })();
  });

  section.append(heading, back, importBtn, input, importHint, consent, status, deviceRow, emptyNote);
  section.hidden = true;
  return {
    element: section,
    show() {
      refresh();
      section.hidden = false;
      heading.focus();
    },
    hide() {
      section.hidden = true;
    },
  };
}
