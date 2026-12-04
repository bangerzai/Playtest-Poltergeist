import { afterEach, describe, expect, it, vi } from 'vitest';
import { startBelfry } from '../../src/belfry/app';
import { PROPOSED_CAMERA_DROP, VIEWPORT } from '../../src/belfry/level';
import { belfryFixture } from '../../src/belfry/recording';
import { MAP_SCALE, VEIL_KEY, captionText, clearRegions, createVeil, driftOffset, noiseField, veilPreference } from '../../src/belfry/veil';
import { stubContext } from './live-capture';

const memory = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[VEIL_KEY, initial]]);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const throwing = {
  getItem: (): string | null => {
    throw new Error('denied');
  },
  setItem: (): void => {
    throw new Error('denied');
  },
};

describe('veil preference', () => {
  it('is off by default', () => {
    expect(veilPreference('', memory()).on).toBe(false);
  });
  it('reads the stored choice', () => {
    expect(veilPreference('', memory('0')).on).toBe(false);
    expect(veilPreference('', memory('1')).on).toBe(true);
  });
  it('lets ?veil win over what is stored', () => {
    expect(veilPreference('?veil=0', memory('1')).on).toBe(false);
    expect(veilPreference('?mode=judge&veil=1', memory('0')).on).toBe(true);
  });
  it('ignores other ?veil values', () => {
    expect(veilPreference('?veil=maybe', memory('0')).on).toBe(false);
    expect(veilPreference('?veil=maybe', memory()).on).toBe(false);
    expect(veilPreference('?veil=maybe', memory('1')).on).toBe(true);
  });
  it('saves the choice under poltergeist.veil', () => {
    const m = memory();
    const pref = veilPreference('', m);
    pref.set(false);
    expect(m.data.get('poltergeist.veil')).toBe('0');
    pref.set(true);
    expect(m.data.get('poltergeist.veil')).toBe('1');
  });
  it('treats storage that throws as off and keeps working', () => {
    const pref = veilPreference('', throwing);
    expect(pref.on).toBe(false);
    expect(() => pref.set(true)).not.toThrow();
    expect(pref.on).toBe(true);
  });
});

describe('clear regions and wording', () => {
  it('puts the recorded view at half scale where the camera is', () => {
    const r = clearRegions({ x: 200, y: 100 }, null);
    expect(r.recorded).toEqual({ x: 200 * MAP_SCALE, y: 100 * MAP_SCALE, w: VIEWPORT.width * MAP_SCALE, h: VIEWPORT.height * MAP_SCALE });
    expect(r.proposed).toBeNull();
  });
  it('moves with the camera and adds the proposed view when comparing', () => {
    const a = clearRegions({ x: 0, y: 0 }, { x: 0, y: PROPOSED_CAMERA_DROP });
    const b = clearRegions({ x: 40, y: 0 }, { x: 40, y: PROPOSED_CAMERA_DROP });
    expect(b.recorded.x - a.recorded.x).toBe(20);
    expect(a.proposed!.y).toBe(PROPOSED_CAMERA_DROP * MAP_SCALE);
    expect(a.proposed!.w).toBe(a.recorded.w);
  });
  it('describes the screen, not the player', () => {
    const on = captionText(true, false);
    expect(on).toBe('Mist covers what the player\u2019s screen did not show at this moment.');
    expect(captionText(true, true)).toContain('lower camera');
    expect(captionText(false, false)).toMatch(/off/i);
    for (const s of [on, captionText(true, true)]) expect(s).not.toMatch(/notic|attention|intend|missed|overlook/i);
  });
});

describe('mist texture and drift', () => {
  it('is deterministic, in range and tileable-sized', () => {
    const a = noiseField(32, 18, 7, 4);
    const b = noiseField(32, 18, 7, 4);
    expect(a.length).toBe(32 * 18);
    expect([...a]).toEqual([...b]);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
    expect(new Set(a).size).toBeGreaterThan(50);
  });
  it('drifts slowly and stays inside the texture', () => {
    expect(driftOffset(0)).toEqual({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
    const d = driftOffset(1000);
    expect(Math.abs(d.a.x)).toBeLessThan(20);
    for (const ms of [0, 5e3, 3.6e6, 1e9]) {
      const o = driftOffset(ms);
      for (const p of [o.a, o.b]) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThan(640);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThan(360);
      }
    }
  });
});

describe('veil element', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });
  const mounted = (on: boolean) => {
    const m = memory(on ? '1' : '0');
    const fig = document.createElement('figure');
    fig.innerHTML = '<figcaption>Ghost trail</figcaption>';
    const map = document.createElement('canvas');
    fig.append(map);
    document.body.append(fig);
    const veil = createVeil(veilPreference('', m));
    veil.mount(fig, map);
    return { veil, fig, map, m };
  };

  it('puts a decorative, pointer-transparent overlay above the map canvas', () => {
    const { veil, map } = mounted(true);
    const layer = veil.stage.querySelector('canvas.veil-layer') as HTMLCanvasElement;
    expect(veil.stage.firstElementChild).toBe(map);
    expect(layer).not.toBe(map);
    expect(veil.stage.lastElementChild).toBe(layer);
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.style.pointerEvents).toBe('none');
    expect(layer.hidden).toBe(false);
    veil.dispose();
  });
  it('has a labelled toggle with aria-pressed that flips, saves and hides the overlay', () => {
    const { veil, fig, m } = mounted(true);
    const t = veil.toggle;
    expect(fig.querySelector('figcaption')!.contains(t)).toBe(true);
    expect(t.textContent).toBe('Veil the unseen');
    expect(t.getAttribute('aria-pressed')).toBe('true');
    expect(veil.caption.textContent).toContain('Mist covers');
    t.click();
    expect(t.getAttribute('aria-pressed')).toBe('false');
    expect((veil.stage.querySelector('.veil-layer') as HTMLElement).hidden).toBe(true);
    expect(m.data.get('poltergeist.veil')).toBe('0');
    expect(veil.caption.textContent).toMatch(/off/i);
    t.click();
    expect(t.getAttribute('aria-pressed')).toBe('true');
    expect(m.data.get('poltergeist.veil')).toBe('1');
    veil.dispose();
  });
  it('mentions the lighter patch while comparing and drops it afterwards', () => {
    const { veil } = mounted(true);
    veil.update({ x: 10, y: 20 }, { x: 10, y: 120 });
    expect(veil.caption.textContent).toContain('lighter patch');
    veil.update({ x: 10, y: 20 }, null);
    expect(veil.caption.textContent).not.toContain('lighter patch');
    veil.dispose();
  });
});

describe('veil motion', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });
  const build = () => {
    const fig = document.createElement('figure');
    const map = document.createElement('canvas');
    fig.append(map);
    document.body.append(fig);
    const veil = createVeil(veilPreference('?veil=1', memory()));
    veil.mount(fig, map);
    return veil;
  };
  it('runs the drift loop normally', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    build().dispose();
    expect(raf).toHaveBeenCalled();
  });
  it('does not animate under prefers-reduced-motion', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
    const veil = build();
    veil.update({ x: 0, y: 0 }, null);
    expect(raf).not.toHaveBeenCalled();
    veil.dispose();
  });
  it('does not animate while the tab is hidden', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const veil = build();
    veil.update({ x: 0, y: 0 }, null);
    expect(raf).not.toHaveBeenCalled();
    veil.dispose();
    state.mockRestore();
  });
});
describe('veil drawing', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });
  it('cuts a hole for the recorded view, with the proposed one lighter and outlined', () => {
    const stub = stubContext();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const fig = document.createElement('figure');
      const map = document.createElement('canvas');
      fig.append(map);
      document.body.append(fig);
      const veil = createVeil(veilPreference('?veil=1', memory()));
      veil.mount(fig, map);
      stub.calls.length = 0;
      veil.update({ x: 100, y: 50 }, null);
      const names = stub.calls.map((c) => c[0]);
      expect(names).toContain('fillRect');
      expect(stub.calls.some((c) => c[0] === 'set globalCompositeOperation' && c[1] === 'destination-out')).toBe(true);
      expect(names).not.toContain('strokeRect');
      stub.calls.length = 0;
      veil.update({ x: 100, y: 50 }, { x: 100, y: 150 });
      expect(stub.calls.map((c) => c[0])).toContain('strokeRect');
      veil.dispose();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
});

describe('veil on the Belfry replay screen', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });
  const open = (search: string) => {
    const host = document.createElement('div');
    document.body.append(host);
    startBelfry(host, search);
    return host;
  };

  it('is off by default', () => {
    const host = open('?mode=judge&replay=belfry');
    expect(host.querySelector('#belfry-veil-toggle')!.getAttribute('aria-pressed')).toBe('false');
  });
  it('sits near the map heading when on, with the caption under the map', () => {
    const host = open('?mode=judge&veil=1');
    const toggle = host.querySelector('#belfry-veil-toggle') as HTMLButtonElement;
    const fig = host.querySelector('#belfry-map-fig')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(fig.querySelector('figcaption')!.textContent).toContain('Ghost trail');
    expect(fig.querySelector('figcaption')!.contains(toggle)).toBe(true);
    expect(fig.querySelector('#belfry-map + .veil-layer')).not.toBeNull();
    expect(fig.querySelector('.veil-caption')!.textContent).toContain('player\u2019s screen did not show');
  });
  it('starts off with ?veil=0', () => {
    const host = open('?mode=judge&veil=0');
    expect(host.querySelector('#belfry-veil-toggle')!.getAttribute('aria-pressed')).toBe('false');
  });
  it('keeps the proposed-camera caption in step with Compare cameras', () => {
    const host = open('?mode=judge&veil=1');
    const caption = host.querySelector('.veil-caption')!;
    (host.querySelector('#belfry-preview') as HTMLButtonElement).click();
    expect(caption.textContent).toContain('lower camera');
    (host.querySelector('#belfry-preview') as HTMLButtonElement).click();
    expect(caption.textContent).not.toContain('lower camera');
  });
  it('uses the scripted fixture as before', () => {
    expect(belfryFixture().ticks.length).toBeGreaterThan(0);
  });
});
