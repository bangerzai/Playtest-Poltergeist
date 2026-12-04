export type PlaybackAnnouncement = 'playing' | 'paused' | 'reached end';

const PLAYBACK_TEXT: Readonly<Record<PlaybackAnnouncement, string>> = {
  playing: 'Playing',
  paused: 'Paused',
  'reached end': 'Reached end',
};

/**
 * Owns the single visually hidden `aria-live="polite"` region.
 * Only deliberate actions call it (step, seek, play, pause, reached end).
 * The playback loop must never call it per tick.
 */
export class Announcer {
  /** The one live region. Append it to the page once. */
  readonly region: HTMLElement;
  private log: string[] = [];
  private total = 0;

  constructor(doc: Document = document) {
    const r = doc.createElement('div');
    r.id = 'viewer-live';
    r.setAttribute('aria-live', 'polite');
    r.setAttribute('aria-atomic', 'true');
    // Visually hidden but still read by assistive technology.
    r.style.cssText =
      'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;';
    this.region = r;
  }

  /** Deliberate step or seek: states the tick, the door state and the key fact. */
  announce(tick: number, doorState: string, keyFact: string): void {
    this.say(`Tick ${tick}. Door ${doorState}. ${keyFact}.`);
  }

  /** Playback state change. `detail` is the same tick, door and key summary. */
  announceState(state: PlaybackAnnouncement, detail = ''): void {
    this.say(detail ? `${PLAYBACK_TEXT[state]}. ${detail}` : `${PLAYBACK_TEXT[state]}.`);
  }

  /** A deliberate one-off message, for example entering a comparison or selecting a ghost. */
  announceText(text: string): void {
    this.say(text);
  }

  /** Every message sent to the region, oldest first (last 100 kept). */
  get messages(): readonly string[] {
    return this.log;
  }

  /** Total number of announcements made. */
  get count(): number {
    return this.total;
  }

  private say(text: string): void {
    this.total += 1;
    this.log.push(text);
    if (this.log.length > 100) this.log.shift();
    this.region.textContent = text;
  }
}
