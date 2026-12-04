import { afterEach, expect, it, vi } from 'vitest';
import { startLantern } from '../../src/lantern/app';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('plays from frame zero even when the first refresh predates the click and the OS requests reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  let refresh: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    refresh = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const host = document.createElement('main');
  document.body.append(host);
  startLantern(host, '?mode=judge&replay=lantern&tick=0');
  const play = host.querySelector<HTMLButtonElement>('#la-play-pause')!;
  const range = host.querySelector<HTMLInputElement>('#la-tick')!;
  expect(play.disabled).toBe(false);
  play.click();
  refresh!(998);
  expect(host.querySelector('#la-position')!.textContent).toMatch(/^0:00\.0 /);
  refresh!(1200);
  expect(range.value).toBe('6');
  play.click();
  expect(play.textContent).toBe('Play');
  play.click();
  refresh!(100000);
  expect(play.getAttribute('aria-label')).toBe('Replay from start');
  range.value = '1';
  range.dispatchEvent(new Event('input'));
  expect(play.getAttribute('aria-label')).toBe('Play replay');
  expect(range.value).toBe('1');
});
