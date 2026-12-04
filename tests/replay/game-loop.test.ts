import { describe, expect, it } from 'vitest';
import { GameSession, InputCollector, MAX_CATCH_UP_TICKS, TICK_MS, ticksDue, uniqueRunId } from '../../src/ui/loop';

describe('game loop logic', () => {
  it('records one entry per tick and ends the run on end-run', () => {
    const s = new GameSession({ origin: 'developer' });
    const input = new InputCollector();
    input.keyDown('ArrowRight');
    for (let i = 0; i < 5; i++) s.advance(input.take());
    expect(s.ended).toBe(false);
    input.keyDown('Escape');
    s.advance(input.take());
    expect(s.ended).toBe(true);
    s.advance(input.take()); // ignored after the end
    const rec = s.finish();
    expect(rec.ticks).toHaveLength(7);
    expect(rec.ticks.map((t) => t.tick)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rec.events.map((e) => e.name)).toEqual(['room_entered', 'run_ended']);
  });

  it('maps WASD and one-shot actions', () => {
    const input = new InputCollector();
    input.keyDown('w');
    input.keyDown('E');
    expect(input.take()).toMatchObject({ up: true, pickup: true, endRun: false });
    expect(input.take()).toMatchObject({ up: true, pickup: false });
    input.keyUp('w');
    expect(input.take().up).toBe(false);
  });

  it('picks a run ID not already taken', () => {
    const ids = ['a', 'a', 'b'];
    expect(uniqueRunId(['a'], () => ids.shift()!)).toBe('b');
  });

  it('runs a fixed 30 Hz step and caps catch-up', () => {
    expect(ticksDue(0, TICK_MS * 2.5).ticks).toBe(2);
    expect(ticksDue(0, 10_000).ticks).toBe(MAX_CATCH_UP_TICKS);
  });
});
