import { afterEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording, isReviewerMode, Recorder } from '../../src/recording';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

describe('isReviewerMode', () => {
  it.each([
    ['?mode=reviewer', true],
    ['?x=1&mode=reviewer', true],
    ['', false],
    ['?mode=reviewerx', false],
    ['?mode=Reviewer', false],
    ['?xmode=reviewer', false],
  ])('%j -> %s', (search, expected) => {
    expect(isReviewerMode(search)).toBe(expected);
  });
});

describe('Recorder origin', () => {
  const origin = (o: ConstructorParameters<typeof Recorder>[0]) => new Recorder(o).finish().origin;

  it('is human without reviewer mode and developer with it', () => {
    expect(origin({ search: '' })).toBe('human');
    expect(origin({})).toBe('human');
    expect(origin({ search: '?mode=reviewer' })).toBe('developer');
  });

  it('keeps an explicit scripted-fixture override', () => {
    expect(origin({ origin: 'scripted-fixture', search: '?mode=reviewer' })).toBe('scripted-fixture');
  });
});

describe('viewer origin text', () => {
  let handle: ViewerHandle | null = null;
  let host: HTMLElement;
  afterEach(() => {
    handle?.destroy();
    host?.remove();
    handle = null;
  });
  const open = (origin: 'human' | 'developer'): string => {
    host = document.createElement('div');
    document.body.append(host);
    const rec = { ...buildFixtureRecording(), runId: `r-${origin}`, origin };
    handle = openViewer({ container: host, recording: rec, onPlayAgain: () => {} });
    return host.textContent ?? '';
  };

  it('shows unverified self-play for a human recording, with the exclusion note', () => {
    const t = open('human');
    expect(t).toContain('origin: unverified self-play');
    expect(t).toContain('not a consented playtest');
    expect(document.getElementById('viewer-meta')?.textContent).toContain('unverified self-play');
  });

  it('shows developer for a reviewer recording', () => {
    const t = open('developer');
    expect(t).toContain('origin: developer');
    expect(t).not.toContain('origin: unverified self-play');
  });
});
