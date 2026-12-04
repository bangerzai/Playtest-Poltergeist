import { CURRENT_PRESENTATION_VERSION } from '../render/version';
import { roomA } from '../sim/room';
import { initialState, step, type SimInput, type SimState } from '../sim/step';
import { getBuildId } from './build';
import { Recorder } from './recorder';
import type { Recording } from './types';

export const FIXTURE_RUN_ID = 'fixture-door-and-key';
export const FIXTURE_LABEL = 'Fixture: door and key';

/** Repeat one input for n ticks. */
function hold(input: SimInput, n: number): SimInput[] {
  return Array.from({ length: n }, () => ({ ...input }));
}

/**
 * Scripted inputs, one per tick: walk right into the door space (the door swings open),
 * walk back left toward the key, step up beside it, then pick it up.
 */
export const FIXTURE_INPUTS: readonly SimInput[] = [
  ...hold({ right: true }, 92),
  ...hold({}, 12), // let the door finish swinging
  ...hold({ left: true }, 26),
  ...hold({ up: true }, 8),
  { pickup: true },
  ...hold({}, 5),
];

function buildFixture(presentationVersion: number | null): Recording {
  return runScripted(FIXTURE_RUN_ID, FIXTURE_LABEL, FIXTURE_INPUTS, presentationVersion);
}

function runScripted(
  runId: string,
  label: string,
  inputs: readonly SimInput[],
  presentationVersion: number | null,
): Recording {
  const recorder = new Recorder({
    origin: 'scripted-fixture',
    runId,
    room: roomA,
    buildId: getBuildId(),
    presentationVersion,
  });
  let state: SimState = initialState(roomA);
  recorder.record(state);
  for (const input of inputs) {
    state = step(state, input, roomA);
    recorder.record(state);
  }
  const rec = recorder.finish();
  rec.runLabel = label;
  return rec;
}

export const SECOND_FIXTURE_RUN_ID = 'fixture-door-first-return';
export const SECOND_FIXTURE_LABEL = 'Fixture: door opened first, then return';

/**
 * Second scripted run: walk right into the door space first (the door swings open and stays open),
 * walk back left to x=464, y=300, a position the first fixture also occupies while its door is
 * still closed, then end the run there. The key is never picked up.
 */
export const SECOND_FIXTURE_INPUTS: readonly SimInput[] = [
  ...hold({ right: true }, 90),
  ...hold({}, 12), // let the door finish swinging
  ...hold({ left: true }, 24),
  { endRun: true },
];

export function buildSecondFixtureRecording(): Recording {
  return runScripted(
    SECOND_FIXTURE_RUN_ID,
    SECOND_FIXTURE_LABEL,
    SECOND_FIXTURE_INPUTS,
    CURRENT_PRESENTATION_VERSION,
  );
}

/** Run the simulation over the scripted inputs and record it with the current presentation (version 2). Deterministic. */
export function buildFixtureRecording(): Recording {
  return buildFixture(CURRENT_PRESENTATION_VERSION);
}

/**
 * The same scripted run as a legacy recording: no presentationVersion, key classified by the
 * version 1 rectangle rule. For tests only; it is not listed in the UI.
 */
export function buildLegacyFixtureRecording(): Recording {
  return buildFixture(null);
}

/** The bundled fixture, generated once. Treat as read-only; use `buildFixtureRecording()` for a fresh copy. */
export const fixtureRecording: Recording = buildFixtureRecording();

/** The second bundled fixture, generated once. Treat as read-only. */
export const secondFixtureRecording: Recording = buildSecondFixtureRecording();

/** All bundled scripted fixtures, in listing order. */
export const bundledFixtures: readonly Recording[] = [fixtureRecording, secondFixtureRecording];
