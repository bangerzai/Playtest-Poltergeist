import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startGhostVoice } from '../../src/ui/ghostVoice';
import { GHOST_LINES, ghostLineFor } from '../../src/ui/ghostVoiceLines';
import { REPLAY_SOUND_MUTE_KEY } from '../../src/ui/replaySound';

const empty = 'Empty file. Bring me a saved JSON run.';
const noRuns = 'No runs tucked away here. Use Import a recording (JSON).';

describe('ghost voice lines', () => {
  it('has unique, filename-safe ids', () => {
    const ids = GHOST_LINES.map((line) => line.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it('has a spoken clip for every id', async () => {
    const { existsSync } = await vi.importActual<{ existsSync(path: string): boolean }>('node:fs');
    const missing = GHOST_LINES.map((line) => line.id)
      .filter((id) => !existsSync('public/voice/' + id + '.mp3'));
    expect(missing).toEqual([]);
  });

  it.each([
    ['The screenshot comparison slipped my grasp. Reload and I’ll fetch it.', 'compare-load'],
    ['I can’t line these up. Choose screenshots with the same width and height in pixels.', 'pair-size'],
    ['Those frames eluded me. Select Tap Hook to try again.', 'pair-frames'],
    ['Cedar: My save slipped (QuotaExceededError). Try Haunt my run.', 'save-slipped'],
    [empty, 'import-empty'],
    ['I can’t read that file (NotReadableError). Pick another.', 'import-unreadable'],
    ['Bring me a valid JSON run (ticks must be an array).', 'import-invalid'],
    ['I couldn’t export it (SecurityError). Retry Export run as JSON.', 'export-failed'],
    ['I can’t play this run here. Open it in a build with room revision "foyer-2".', 'play-revision'],
    ['I can’t play this run. The first missing frame is tick 12. Pick a complete recording.', 'play-missing'],
    ['Give me a whole number from 0 to 195.', 'tick-range'],
    ['I can’t draw tick 44. Your run is still here. Try another tick.', 'tick-undrawable'],
    ['Ghost 2 · tick 7 · I can’t draw this view. Try another tick.', 'view-undrawable'],
    [noRuns, 'no-runs'],
  ])('recognizes %s', (text, id) => {
    expect(ghostLineFor(text)?.id).toBe(id);
  });

  it('ignores ordinary page text', () => {
    expect(ghostLineFor('Rewind the jump. Could the player see where to land?')).toBeNull();
    expect(ghostLineFor('Saved on this device.')).toBeNull();
  });
});

describe('ghost voice playback', () => {
  const play = vi.fn<() => Promise<void>>();
  const clips: StubAudio[] = [];
  class StubAudio {
    play = play;
    pause = vi.fn();
    constructor(readonly url: string) { clips.push(this); }
  }
  let stop: () => void;

  function append(text: string) {
    const element = document.createElement('p');
    element.textContent = text;
    document.body.append(element);
    return element;
  }

  // Flush both the observer callback and the continuation of play().
  async function deliver() {
    await Promise.resolve();
    await Promise.resolve();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    play.mockReset().mockResolvedValue(undefined);
    clips.length = 0;
    vi.stubGlobal('Audio', StubAudio);
    stop = startGhostVoice(document.body);
  });

  afterEach(() => {
    stop();
    document.body.replaceChildren();
    localStorage.removeItem(REPLAY_SOUND_MUTE_KEY);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('starts once, plays the first match in a batch, and allows a repeat at six seconds', async () => {
    expect(startGhostVoice()).toBe(stop);
    append(empty);
    append(noRuns);
    await deliver();
    expect(clips.map((clip) => clip.url)).toEqual([import.meta.env.BASE_URL + 'voice/import-empty.mp3']);
    expect(play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5999);
    append(empty);
    await deliver();
    expect(play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    append(empty);
    await deliver();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('interrupts for a different id and remembers the interrupted line', async () => {
    append(empty);
    await deliver();
    append(noRuns);
    await deliver();
    expect(clips[0].pause).toHaveBeenCalledOnce();
    expect(clips[1].url).toBe(import.meta.env.BASE_URL + 'voice/no-runs.mp3');
    append(empty);
    await deliver();
    expect(play).toHaveBeenCalledTimes(2);
    stop();
    expect(clips[1].pause).toHaveBeenCalledOnce();
    append('Give me a whole number from 0 to 195.');
    await deliver();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('stops on same-tab mute and stays silent while muted', async () => {
    append(empty);
    await deliver();
    localStorage.setItem(REPLAY_SOUND_MUTE_KEY, '1');
    vi.advanceTimersByTime(250);
    expect(clips[0].pause).toHaveBeenCalledOnce();
    append(noRuns);
    await deliver();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('retries an identical line immediately after rejected playback', async () => {
    play.mockRejectedValueOnce(new Error('autoplay blocked'));
    append(empty);
    await deliver();
    append(empty);
    await deliver();
    expect(play).toHaveBeenCalledTimes(2);
    expect(clips[1].url).toBe(clips[0].url);
  });

  it('reads character changes from their parent and skips disconnected, long, script and style text', async () => {
    append(empty).remove();
    append(empty.padEnd(601));
    for (const tag of ['script', 'style']) {
      const wrapper = append('');
      const child = document.createElement(tag);
      if (tag === 'script') child.setAttribute('type', 'text/plain');
      child.textContent = empty;
      wrapper.append(child);
    }
    const parent = append('Empty file. ');
    const tail = document.createTextNode('Waiting.');
    parent.append(tail);
    await deliver();
    expect(play).not.toHaveBeenCalled();
    tail.data = 'Bring me a saved JSON run.';
    await deliver();
    expect(play).toHaveBeenCalledOnce();
  });
});
