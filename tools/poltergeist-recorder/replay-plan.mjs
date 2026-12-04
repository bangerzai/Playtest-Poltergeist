// Turns a parsed capture's recorded inputs into the ordered list of browser
// actions that replay.mjs performs. Pure: no browser, no I/O, no clock.

import { captureLength } from '../../src/capture/timeline.ts';

const KEY_KINDS = new Set(['keydown', 'keyup']);
const POINTER_KINDS = new Set(['pointerdown', 'pointermove', 'pointerup']);

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Build the replay plan for a capture.
 * @param {import('../../src/capture/format').Capture} capture
 * @param {number} [settleMs] wait after the last input before releasing; defaults to the capture's remaining length
 * @returns {import('./replay-plan.d.mts').ReplayPlan}
 */
export function buildReplayPlan(capture, settleMs) {
  if (settleMs !== undefined && !(isNumber(settleMs) && settleMs >= 0)) {
    throw new RangeError(`settleMs must be a finite number of milliseconds >= 0, got ${String(settleMs)}`);
  }

  const inputs = Array.isArray(capture.inputs) ? capture.inputs : [];
  // Time order, keeping the recorded order of inputs that share a time.
  const ordered = inputs
    .map((input, index) => ({ input, index }))
    .sort((a, b) => a.input.t - b.input.t || a.index - b.index);

  const actions = [];
  const skipped = [];
  const heldKeys = new Set(); // insertion order = order pressed
  let pointerDown = false;
  let lastPointer = null;
  let lastInputTime = 0;

  for (const { input, index } of ordered) {
    const { t, kind } = input;
    if (t > lastInputTime) lastInputTime = t;

    if (KEY_KINDS.has(kind)) {
      if (typeof input.key !== 'string' || input.key === '') {
        skipped.push({ index, t, kind, reason: 'key input has no key' });
        continue;
      }
      actions.push({ t, kind, key: input.key });
      if (kind === 'keydown') {
        heldKeys.add(input.key);
      } else {
        heldKeys.delete(input.key);
      }
      continue;
    }

    if (POINTER_KINDS.has(kind)) {
      let x;
      let y;
      if (isNumber(input.x) && isNumber(input.y)) {
        x = input.x;
        y = input.y;
      } else if (lastPointer) {
        ({ x, y } = lastPointer);
      } else {
        skipped.push({ index, t, kind, reason: 'pointer input has no position and no earlier pointer position exists' });
        continue;
      }
      lastPointer = { x, y };
      actions.push({ t, kind, x, y });
      if (kind === 'pointerdown') pointerDown = true;
      else if (kind === 'pointerup') pointerDown = false;
      continue;
    }

    skipped.push({ index, t, kind: String(kind), reason: `unknown input kind ${JSON.stringify(kind)}` });
  }

  let endTime = settleMs === undefined ? captureLength(capture) : lastInputTime + settleMs;
  for (const action of actions) {
    if (action.t > endTime) endTime = action.t;
  }

  for (const key of heldKeys) {
    actions.push({ t: endTime, kind: 'keyup', key, release: true });
  }
  if (pointerDown && lastPointer) {
    actions.push({ t: endTime, kind: 'pointerup', x: lastPointer.x, y: lastPointer.y, release: true });
  }

  return { actions, lastInputTime, endTime, skipped };
}
