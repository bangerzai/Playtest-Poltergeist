/** Plays clips for ghost messages as they appear. Screen readers still get the text through the existing live regions. */
import { ghostLineFor } from './ghostVoiceLines';
import { REPLAY_SOUND_MUTE_KEY } from './replaySound';

let stopVoice: (() => void) | undefined;

function muted(): boolean {
  try {
    return globalThis.localStorage?.getItem(REPLAY_SOUND_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function changedLine(node: Node) {
  if (!node.isConnected) return null;
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  if (!(element instanceof Element) || element.closest('script, style')) return null;
  let text = element.textContent ?? '';
  if (!text || text.length > 600) return null;
  if (element.querySelector('script, style')) {
    const copy = element.cloneNode(true) as Element;
    for (const hidden of copy.querySelectorAll('script, style')) hidden.remove();
    text = copy.textContent ?? '';
  }
  return ghostLineFor(text);
}

export function startGhostVoice(root?: Node): () => void {
  if (stopVoice) return stopVoice;
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || typeof Audio === 'undefined') {
    return () => {};
  }

  const lastSpoken = new Map<string, number>();
  let active: HTMLAudioElement | undefined;
  let pendingId: string | undefined;
  let muteTimer: ReturnType<typeof setInterval> | undefined;

  function stopClip(): void {
    clearInterval(muteTimer);
    pendingId = undefined;
    if (active) {
      active.onended = active.onerror = null;
      active.pause();
      active = undefined;
    }
  }

  async function speak(id: string): Promise<void> {
    if (muted() || pendingId === id || Date.now() - (lastSpoken.get(id) ?? -Infinity) < 6000) return;
    stopClip();
    let clip: HTMLAudioElement | undefined;
    try {
      clip = new Audio(import.meta.env.BASE_URL + 'voice/' + id + '.mp3');
      active = clip;
      pendingId = id;
      clip.volume = 0.85;
      clip.onended = clip.onerror = stopClip;
      muteTimer = setInterval(() => { if (muted()) stopClip(); }, 150);
      await clip.play();
      if (active === clip) {
        pendingId = undefined;
        lastSpoken.set(id, Date.now());
      }
    } catch {
      // Blocked autoplay or a missing clip can be retried on the next matching message.
      if (active === clip) stopClip();
    }
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const nodes = record.type === 'characterData' ? [record.target] : record.addedNodes;
      for (const node of nodes) {
        const line = changedLine(node);
        if (line) {
          void speak(line.id);
          return;
        }
      }
    }
  });
  observer.observe(root ?? document, { childList: true, subtree: true, characterData: true });
  const stop = () => {
    observer.disconnect();
    stopClip();
    if (stopVoice === stop) stopVoice = undefined;
  };
  stopVoice = stop;
  return stop;
}

export const isGhostVoiceMuted = muted;
