import html from '../../index.html?raw';
import { afterEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording } from '../../src/recording';
import { GOAL_TEXT } from '../../src/render/scene';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

const page = new DOMParser().parseFromString(html, 'text/html');

describe('objective in the page', () => {
  it('has a visible objective element equal to GOAL_TEXT', () => {
    const el = page.getElementById('objective');
    expect(el).not.toBeNull();
    expect(el!.textContent!.trim()).toBe(GOAL_TEXT);
    expect(el!.hasAttribute('hidden')).toBe(false);
    expect(el!.closest('[aria-live],[role="status"],[role="alert"]')).toBeNull();
  });

  it('names the game canvas and describes it by the objective', () => {
    const canvas = page.getElementById('game')!;
    expect(canvas.getAttribute('aria-label')).toBeTruthy();
    expect(canvas.getAttribute('aria-describedby')).toBe('objective');
  });
});

describe('viewer canvases', () => {
  let handle: ViewerHandle | null = null;
  let host: HTMLElement;
  afterEach(() => {
    handle?.destroy();
    host?.remove();
    handle = null;
  });

  it('have accessible names and image roles', () => {
    host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: buildFixtureRecording(), onPlayAgain: () => {} });
    for (const id of ['viewer-plan', 'viewer-original']) {
      const c = document.getElementById(id)!;
      expect(c.getAttribute('role')).toBe('img');
      expect(c.getAttribute('aria-label')).toBeTruthy();
    }
  });
});
