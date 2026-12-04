import { FIXTURE_INPUTS } from '../../src/recording';
import { classifyKey } from '../../src/render/classify';
import { toPresentationState, type PresentationState } from '../../src/render/presentation';
import { buildScene, drawFrame, type DrawCommand } from '../../src/render/scene';
import { roomA } from '../../src/sim/room';
import { initialState, step, type SimState } from '../../src/sim/step';

export interface Capture {
  state: PresentationState;
  commands: DrawCommand[];
  ctxCalls: unknown[][];
}

/** Records every call and property assignment drawFrame makes on a canvas context. */
export function stubContext(): { ctx: CanvasRenderingContext2D; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, prop) => (...args: unknown[]) => {
      calls.push([String(prop), ...args]);
    },
    set: (_t, prop, value) => {
      calls.push(['set ' + String(prop), value]);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

export function capture(state: PresentationState, version = 1): Capture {
  const { ctx, calls } = stubContext();
  drawFrame(ctx, state, roomA, version);
  return { state, commands: buildScene(state, roomA, version), ctxCalls: calls };
}

/** Live run at a presentation version: sim + toPresentationState + classifyKey, independent of the Recorder. */
export function runLive(version: number): Capture[] {
  const out: Capture[] = [];
  let sim: SimState = initialState(roomA);
  const present = (s: SimState): PresentationState => {
    const draft = toPresentationState(s, roomA, null);
    return toPresentationState(s, roomA, s.keyCollected ? null : classifyKey(draft, roomA, version));
  };
  out.push(capture(present(sim), version));
  for (const input of FIXTURE_INPUTS) {
    sim = step(sim, input, roomA);
    out.push(capture(present(sim), version));
  }
  return out;
}
