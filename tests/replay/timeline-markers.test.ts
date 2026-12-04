import { afterEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording } from '../../src/recording';
import { doorChangeTicks, keyDrawingChangeTicks } from '../../src/replay';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

let handle: ViewerHandle | null = null;
let host: HTMLElement;

function open(): ViewerHandle {
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({ container: host, recording: buildFixtureRecording(), onPlayAgain: () => {} });
  return handle;
}
const inspector = (): string => document.getElementById('viewer-inspector')?.textContent ?? '';
const markers = (cls: string): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>(`#viewer-timeline button.${cls}`)];
const clickBtn = (label: string): void =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label)!.click();

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
});

describe('timeline markers', () => {
  it('has one labeled button per door change and key drawing change, distinguishable without colour', () => {
    const rec = buildFixtureRecording();
    open();
    const doors = markers('marker-door');
    const keys = markers('marker-key');
    expect(doors.map((b) => b.getAttribute('aria-label'))).toEqual(
      doorChangeTicks(rec).map((t) => expect.stringContaining(`Door changes at tick ${t}`)),
    );
    expect(keys).toHaveLength(keyDrawingChangeTicks(rec).length);
    expect(doors.length).toBeGreaterThan(0);
    expect(keys.length).toBeGreaterThan(0);
    for (const b of keys) expect(b.getAttribute('aria-label')).toMatch(/^Key drawing state changes at tick \d+: .+ to .+/);
    expect(doors[0].textContent).not.toBe(keys[0].textContent);
    expect(doors[0].textContent).toContain('Door');
    expect(keys[0].textContent).toContain('Key');
    expect(doors.every((b) => b.tagName === 'BUTTON' && b.type === 'button')).toBe(true);
  });

  it('seeks to the marker tick, and scrubbing back restores the earlier inspector text', () => {
    const rec = buildFixtureRecording();
    const v = open();
    const keyTicks = keyDrawingChangeTicks(rec);
    const covered = keyTicks.find((t) => rec.ticks[t].keyDrawingState === 'fully covered')!;
    const earlier = keyTicks[0];
    const earlierBtn = markers('marker-key').find((b) => b.getAttribute('aria-label')!.includes(`tick ${earlier}:`))!;

    earlierBtn.click();
    expect(v.state().tick).toBe(earlier);
    const earlierText = inspector();

    v.update({ ...v.state(), tick: v.state().finalTick });
    expect(inspector()).not.toBe(earlierText);

    earlierBtn.click();
    expect(v.state().tick).toBe(earlier);
    expect(inspector()).toBe(earlierText);

    // Range input also seeks backward from the covered state until the key is fully drawn again.
    const range = document.getElementById('viewer-tick') as HTMLInputElement;
    v.update({ ...v.state(), tick: covered });
    expect(inspector()).toContain('fully covered');
    range.value = String(Math.max(0, earlier - 1));
    range.dispatchEvent(new Event('input'));
    expect(v.state().tick).toBe(earlier - 1);

    // Step back reaches the same state tick by tick.
    v.update({ ...v.state(), tick: covered });
    for (let i = 0; i < 200 && !inspector().includes('Key drawing state: fully drawn'); i++) clickBtn('Step back');
    expect(inspector()).toContain('Key drawing state: fully drawn');
  });
});
