import { afterEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording, getBuildId, parse, serialize } from '../../src/recording';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

// jsdom has no canvas; the viewer skips drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

let handle: ViewerHandle | null = null;
let host: HTMLElement;

function open(rec = buildFixtureRecording()): ViewerHandle {
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({ container: host, recording: rec, onPlayAgain: () => {} });
  return handle;
}
const text = (id: string): string => document.getElementById(id)?.textContent ?? '';

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
});

describe('viewer inspector', () => {
  it('shows door, drawing state and collection as separate facts for the fixture', () => {
    const rec = buildFixtureRecording();
    const v = open(rec);
    const before = rec.ticks.find((t) => t.door.open === 0 && t.keyDrawingState === 'fully drawn')!;
    const after = rec.ticks.find((t) => t.door.open === 10 && t.keyDrawingState === 'fully covered')!;
    const collected = rec.ticks.find((t) => t.keyCollected)!;

    v.update({ ...v.state(), tick: before.tick });
    expect(text('viewer-inspector')).toContain('Door: closed');
    expect(text('viewer-inspector')).toContain('Key drawing state: fully drawn');
    expect(text('viewer-inspector')).toContain('Key not collected');

    v.update({ ...v.state(), tick: after.tick });
    expect(text('viewer-inspector')).toContain('Door: open');
    expect(text('viewer-inspector')).toContain('Key drawing state: fully covered');

    v.update({ ...v.state(), tick: collected.tick });
    expect(text('viewer-inspector')).not.toContain('Key drawing state');
    expect(text('viewer-inspector')).toContain(`Key collected at tick ${collected.tick}`);
  });

  it('lists run label and origin as text and shows build and revision', () => {
    open();
    const options = [...document.querySelectorAll('#viewer-run option')].map((o) => o.textContent);
    expect(options.some((t) => t?.includes('origin: scripted fixture'))).toBe(true);
    expect(text('viewer-build')).toContain(`Build: ${getBuildId()}.`);
    expect(text('viewer-build')).toContain('Room revision: A');
  });

  it('validates a legacy recording without buildId and shows "unknown" as the build', () => {
    const legacy: any = { ...buildFixtureRecording(), runId: 'legacy-run' };
    delete legacy.buildId;
    const r = parse(serialize(legacy));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.buildId).toBeUndefined();
    open(r.value);
    expect(text('viewer-build')).toContain('Build: unknown.');
  });

  it('disables controls and draws no geometry when the revision is unavailable', () => {
    const rec = { ...buildFixtureRecording(), runId: 'other', roomRevision: 'Z' };
    open(rec);
    expect(text('viewer-unavailable')).toContain('"Z"');
    expect((document.getElementById('viewer-tick') as HTMLInputElement).disabled).toBe(true);
    expect((document.getElementById('viewer-plan') as HTMLCanvasElement).hidden).toBe(true);
    expect((document.getElementById('viewer-original') as HTMLCanvasElement).hidden).toBe(true);
    const exportBtn = [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Export'));
    expect(exportBtn?.disabled).toBe(false);
  });

  it('names the lowest missing tick for a gapped recording', () => {
    const rec = buildFixtureRecording();
    const gapped = { ...rec, runId: 'gap', ticks: rec.ticks.filter((t) => t.tick !== 5) };
    open(gapped);
    expect(text('viewer-unavailable')).toContain('tick 5');
  });
});
