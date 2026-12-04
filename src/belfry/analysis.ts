/** Facts read from a Belfry recording's own per-tick camera and character geometry. Pure. */
import { LANDING, PROPOSED_CAMERA_DROP, VIEWPORT, WORLD } from './level';
import type { BelfryFrame, BelfryRecording } from './recording';

/** How much of the landing's top surface a camera shows. Visible when any of that edge is inside the frame. */
export function landingInView(cam: { x: number; y: number }): { visible: boolean; belowBy: number } {
  const horizontal = cam.x < LANDING.x + LANDING.w && cam.x + VIEWPORT.width > LANDING.x;
  const top = LANDING.y;
  const vertical = top >= cam.y && top < cam.y + VIEWPORT.height;
  // Distance from the frame's bottom edge (cam.y + height) down to the landing's top.
  return { visible: horizontal && vertical, belowBy: Math.max(0, top - (cam.y + VIEWPORT.height)) };
}

/** The proposed framing at the same tick: the same camera, PROPOSED_CAMERA_DROP px lower (clamped to the world). */
export function proposedCamera(cam: { x: number; y: number }): { x: number; y: number } {
  return { x: cam.x, y: Math.min(cam.y + PROPOSED_CAMERA_DROP, WORLD.height - VIEWPORT.height) };
}

export interface BelfryFindings {
  /** The takeoff that left the upper floor for good (the crossing), or null when none. */
  takeoff: { tick: number; kind: 'jump' | 'walk-off' } | null;
  /** First tick at or after takeoff with the landing in the recorded view; null when never. */
  landingVisible: number | null;
  /** At takeoff: was the landing in view, and if not, how far below the frame its top was. */
  atTakeoff: { visible: boolean; belowBy: number } | null;
  /** Proposed framing at takeoff: would the landing be in view? */
  proposedAtTakeoff: boolean | null;
  /** Visible at some tick before takeoff, though not at takeoff. */
  visibleBeforeTakeoff: number | null;
  outcome: { kind: 'landed' | 'missed' | 'ended' | 'time-limit' | 'unknown'; tick: number | null };
  takeoffs: number;
}

export function analyseBelfry(rec: Pick<BelfryRecording, 'ticks' | 'events'>): BelfryFindings {
  const t = rec.ticks;
  const takeoffs = rec.events.filter((e) => e.name === 'takeoff');
  // The crossing: the last takeoff after which the ghost never stood on the upper floor again.
  let takeoff: BelfryFindings['takeoff'] = null;
  for (let i = takeoffs.length - 1; i >= 0; i--) {
    const e = takeoffs[i];
    if (!t.slice(e.tick).some((f: BelfryFrame) => f.surface === 'upper')) {
      takeoff = { tick: e.tick, kind: e.kind ?? 'jump' };
      break;
    }
  }
  let landingVisible: number | null = null;
  let visibleBeforeTakeoff: number | null = null;
  let atTakeoff: BelfryFindings['atTakeoff'] = null;
  let proposedAtTakeoff: boolean | null = null;
  if (takeoff) {
    const f = t[takeoff.tick];
    atTakeoff = landingInView(f.camera);
    proposedAtTakeoff = landingInView(proposedCamera(f.camera)).visible;
    for (let i = takeoff.tick; i < t.length; i++) {
      if (landingInView(t[i].camera).visible) {
        landingVisible = i;
        break;
      }
    }
    for (let i = 0; i < takeoff.tick; i++) {
      if (landingInView(t[i].camera).visible) {
        visibleBeforeTakeoff = i;
        break;
      }
    }
  }
  const ev = (n: string) => rec.events.find((e) => e.name === n)?.tick ?? null;
  const landed = ev('landed');
  const outcome: BelfryFindings['outcome'] =
    landed !== null
      ? { kind: 'landed', tick: landed }
      : ev('missed') !== null
        ? { kind: 'missed', tick: ev('missed') }
        : ev('run_ended') !== null
          ? { kind: 'ended', tick: ev('run_ended') }
          : ev('time_limit') !== null
            ? { kind: 'time-limit', tick: ev('time_limit') }
            : { kind: 'unknown', tick: null };
  return { takeoff, landingVisible, atTakeoff, proposedAtTakeoff, visibleBeforeTakeoff, outcome, takeoffs: takeoffs.length };
}

/** One short factual sentence pair for the finding, from the numbers above. No claim about what anyone noticed. */
export function findingText(f: BelfryFindings, tickRate: number): string {
  const sec = (n: number): string => `${(n / tickRate).toFixed(2)} s`;
  if (!f.takeoff) return 'No takeoff recorded: the ghost never left the upper floor.';
  const head = `Takeoff at tick ${f.takeoff.tick} (${f.takeoff.kind === 'jump' ? 'jump' : 'walked off the edge'}).`;
  if (f.atTakeoff?.visible) return `${head} The landing was already in the recorded view.`;
  const below = f.atTakeoff && f.atTakeoff.belowBy > 0 ? ` its top was ${f.atTakeoff.belowBy} px below the recorded frame` : ' it was just outside the recorded frame';
  if (f.landingVisible === null) {
    const earlier = f.visibleBeforeTakeoff !== null ? ` It had been in view earlier, first at tick ${f.visibleBeforeTakeoff}.` : '';
    return `${head} The landing was out of view:${below}, and it never entered the recorded view after takeoff.${earlier}`;
  }
  const gap = f.landingVisible - f.takeoff.tick;
  return `${head} The landing was out of view:${below}. It first entered the recorded view at tick ${f.landingVisible}, ${gap} ticks (${sec(gap)}) after takeoff.`;
}

/** Short measured headline for the replay. */
export function headlineText(f: BelfryFindings): string {
  if (!f.takeoff) return 'No takeoff recorded';
  if (f.atTakeoff?.visible) return 'Landing in view at takeoff';
  if (f.landingVisible === null) return 'Landing never in view after takeoff';
  return `Landing hidden at takeoff, in view ${f.landingVisible - f.takeoff.tick} ticks later`;
}

/** One compact line of the measured numbers behind the headline, plus the outcome. */
export function detailText(f: BelfryFindings, tickRate: number): string {
  const parts: string[] = [];
  if (f.takeoff) {
    parts.push(`Takeoff tick ${f.takeoff.tick}${f.takeoff.kind === 'walk-off' ? ' (walked off)' : ''}`);
    if (f.atTakeoff && !f.atTakeoff.visible) parts.push(f.atTakeoff.belowBy > 0 ? `landing top ${f.atTakeoff.belowBy} px below the frame` : 'landing just outside the frame');
    if (f.landingVisible !== null && !f.atTakeoff?.visible) parts.push(`first in view tick ${f.landingVisible} (${((f.landingVisible - f.takeoff.tick) / tickRate).toFixed(2)} s later)`);
  }
  const o = f.outcome;
  parts.push(o.kind === 'landed' ? `landed tick ${o.tick}` : o.kind === 'missed' ? `missed, tick ${o.tick}` : o.kind === 'ended' ? `ended early, tick ${o.tick}` : o.kind === 'time-limit' ? `stopped, tick ${o.tick}` : 'no ending recorded');
  return parts.join(' \u00b7 ');
}

export function outcomeText(f: BelfryFindings): string {
  switch (f.outcome.kind) {
    case 'landed':
      return `Landed at tick ${f.outcome.tick}.`;
    case 'missed':
      return `Missed the landing: fell out at tick ${f.outcome.tick}.`;
    case 'ended':
      return `Ended early at tick ${f.outcome.tick}.`;
    case 'time-limit':
      return `Stopped at the recording limit, tick ${f.outcome.tick}.`;
    default:
      return 'No ending recorded.';
  }
}
