import { beforeEach, describe, expect, it } from 'vitest';
import { InputCollector } from '../../src/ui/loop';
import { buildPad } from '../../src/ui/pad';

describe('InputCollector pointer input', () => {
  it('a tap shorter than one tick still moves for exactly one tick', () => {
    const c = new InputCollector();
    c.pointerDown('right');
    c.pointerUp('right'); // released before the tick was taken
    expect(c.take().right).toBe(true);
    expect(c.take().right).toBe(false);
  });

  it('holding moves every tick until release', () => {
    const c = new InputCollector();
    c.pointerDown('up');
    expect([c.take().up, c.take().up, c.take().up]).toEqual([true, true, true]);
    c.pointerUp('up');
    expect(c.take().up).toBe(false);
  });

  it('keyboard and pointer are independent: releasing one does not cancel the other', () => {
    const c = new InputCollector();
    c.keyDown('ArrowLeft');
    c.pointerDown('left');
    c.pointerUp('left');
    c.take(); // consumes the latch
    expect(c.take().left).toBe(true); // key still held
    c.keyUp('ArrowLeft');
    c.pointerDown('left');
    expect(c.take().left).toBe(true); // pointer still held
    c.reset();
    expect(c.take().left).toBe(false);
  });
});

describe('on-screen pad', () => {
  beforeEach(() => document.body.replaceChildren());

  it('hidden for a fine pointer by default, revealed by one labeled toggle, with four directions and Pick up', () => {
    const c = new InputCollector();
    const pad = buildPad({ input: c, isRunning: () => true, showByDefault: false });
    document.body.append(pad.element);
    const toggle = document.getElementById('touch-toggle') as HTMLButtonElement;
    expect(document.getElementById('touch-pad')!.hidden).toBe(true);
    expect(toggle.textContent).toBe('Show on-screen controls');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    expect(document.getElementById('touch-pad')!.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const labels = [...document.querySelectorAll('#touch-dirs button')].map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Move up', 'Move left', 'Move right', 'Move down']);
    (document.getElementById('touch-pickup') as HTMLButtonElement).click();
    expect(c.take().pickup).toBe(true);
  });

  it('shown by default for a coarse pointer; keyboard activation of a direction moves one tick', () => {
    const c = new InputCollector();
    const pad = buildPad({ input: c, isRunning: () => true, showByDefault: true });
    document.body.append(pad.element);
    expect(document.getElementById('touch-pad')!.hidden).toBe(false);
    document.getElementById('touch-down')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(c.take().down).toBe(true);
    expect(c.take().down).toBe(false);
  });

  it('does nothing while no run is in progress', () => {
    const c = new InputCollector();
    const pad = buildPad({ input: c, isRunning: () => false, showByDefault: true });
    document.body.append(pad.element);
    (document.getElementById('touch-pickup') as HTMLButtonElement).click();
    document.getElementById('touch-up')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    const t = c.take();
    expect(t.pickup).toBe(false);
    expect(t.up).toBe(false);
  });
});
