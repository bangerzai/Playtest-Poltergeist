import { describe, expect, it } from 'vitest';
import type { ReportTrack, TrackSample } from '../../src/capture/format';
import { nextFullReport, verdictAt } from '../../src/capture/reported';
import { makeCapture } from '../replay/capture-fixture';

// Feature: recorder-checks, Property 17 regression (task 5.3).
// Shrunk case of seeds 527357970, -1354544341 and -1670075166: a screen track with one sample
// {t:0,x:0,y:0,w:0.125,h:0.125}, no cover reported, no camera, query t=0, target 'fully inside the view'.
// The first oracle walked sample times at or after t and gave 0; nextFullReport gave null. "Later" means strictly
// after the query, so null is right: the property was corrected, not the code.
// **Validates: Requirements 5.1, 5.2, 5.3**

const shrunk: TrackSample = { t: 0, x: 0, y: 0, width: 0.125, height: 0.125 };
const screen = (...samples: TrackSample[]): ReportTrack => ({ name: 'thing', space: 'screen', samples });

describe('Feature: recorder-checks, Property 17 regression: "later" is strictly after the query', () => {
  it('gives null for a thing already fully inside the view at t when no later sample qualifies', () => {
    const track = screen(shrunk);
    const capture = makeCapture({ tracks: [track] });
    expect(verdictAt(capture, track, 0)).toMatchObject({ state: 'inside the view', onScreen: 1 });
    expect(nextFullReport(capture, track, 0, 'fully inside the view')).toBeNull();
    expect(nextFullReport(capture, track, 0, 'fully drawn')).toBeNull();
  });

  it('finds the next qualifying sample strictly after t when the thing is already fully inside at t', () => {
    const track = screen(shrunk, { t: 0.5, x: 1.25, y: 0, width: 0.125, height: 0.125 }, { ...shrunk, t: 1.75 });
    const capture = makeCapture({ tracks: [track] });
    expect(nextFullReport(capture, track, 0, 'fully inside the view')).toBe(1.75);
    expect(nextFullReport(capture, track, 0.5, 'fully inside the view')).toBe(1.25);
    expect(nextFullReport(capture, track, 1.75, 'fully inside the view')).toBeNull();
  });

  // Second shrunk case (seed -1691258273, found after the first correction): the same screen track with camera
  // samples at t=0 and t=0.25. The walk counted the camera time 0.25; a screen verdict ignores the camera.
  it('does not count a camera sample as a later time for a screen track', () => {
    const track = screen(shrunk);
    const camera = [{ t: 0, x: 0, y: 0, width: 4, height: 4 }, { t: 0.25, x: 0, y: 0, width: 4, height: 4 }];
    const capture = makeCapture({ camera, tracks: [track] });
    expect(verdictAt(capture, track, 0.25)).toMatchObject({ state: 'inside the view', onScreen: 1 });
    expect(nextFullReport(capture, track, 0, 'fully inside the view')).toBeNull();
  });

  // Found by reading after task 4.3 changed verdictAt so that a rectangle sticking out of the view is never fully
  // drawn. nextFullReport still accepted share * (1 - cover) >= 0.999, so a world rectangle 99.99% inside the view
  // with cover 0 was "fully drawn" there and "partly drawn" in the verdict. The P17 generator uses quarter units and
  // cannot reach a share between 0.999 and 1.
  it('agrees with the verdict for a rectangle 99.99% inside the view with cover 0', () => {
    const camera = [{ t: 0, x: 0, y: 0, width: 1000, height: 100 }];
    const sticking = { x: 0.5, y: 10, width: 999.6, height: 20, covered: 0 };
    const track: ReportTrack = { name: 'sign', space: 'world', samples: [
      { t: 0, x: 2000, y: 10, width: 10, height: 10, covered: 0 }, { t: 1, ...sticking }, { t: 2, ...sticking, x: 0.25, width: 999.5 },
    ] };
    const capture = makeCapture({ camera, tracks: [track] });
    expect(verdictAt(capture, track, 1).state).toBe('partly drawn');
    expect(verdictAt(capture, track, 2).state).toBe('fully drawn');
    expect(nextFullReport(capture, track, 0, 'fully drawn')).toBe(2);
  });
});
