// Generated from src/capture/reported.ts by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: node tools/playtest-poltergeist/build-lib.mjs
                                                                                              
import { seconds } from './timeline.js';

/** Samples are sorted on import. Ties belong to the last report at that time. */
export function afterTime(samples                          , t        )         {
  let lo = 0, hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function sampleAt(samples                        , t        )                             {
  const value = samples[afterTime(samples, t) - 1];
  return value && !('gone' in value) ? value : undefined;
}

                                                                                                                                                                
                                                                 
                                                      
                          
                      
               
                      
                    
                   
                   
                                                      
 
const unitSquare = { x: 0, y: 0, width: 1, height: 1 };
const number = (n        ) => Number(n.toFixed(2));
const side = (d           ) => d === 'left' || d === 'right';
const beside = (d           ) => d + (side(d) ? ' of' : '');
function overlap(start        , length        , span        ) {
  if (start >= span || start <= -length) return 0;
  if (start >= 0 && start + length <= span) return 1;
  if (start >= 0) return Math.min(1, (span - start) / length);
  return Math.min(span, length + start) / length;
}
function onScreenShare(rect            , view            ) {
  return overlap(rect.x - view.x, rect.width, view.width) * overlap(rect.y - view.y, rect.height, view.height);
}

export function verdictAt(capture         , track             , t        )          {
  const rect = sampleAt(track.samples, t);
  if (!rect) return { state: 'absent', text: 'not in the game' };
  const world = track.space === 'world';
  const view = world ? sampleAt(capture.camera ?? [], t) : unitSquare;
  const covered = rect.covered;
  if (!view) return { state: 'unknown', text: 'no camera reported', covered };
  const up = world && capture.world?.yUp;
  // Measure edge gaps in the original units, including an exact zero for touching edges.
  const left = rect.x - view.x, right = view.width - (left + rect.width);
  const low = rect.y - view.y, high = view.height - (low + rect.height);
  const top = up ? high : low, bottom = up ? low : high;
  const screen = { x: left / view.width, y: top / view.height, width: rect.width / view.width, height: rect.height / view.height };
  const onScreen = onScreenShare(rect, view);
  const geometry = { screen, onScreen };
  const lowerGap = -low - rect.height, higherGap = low - view.height;
  const edges                                = [
    ['above', top, up ? higherGap : lowerGap], ['below', bottom, up ? lowerGap : higherGap],
    ['left', left, -left - rect.width], ['right', right, left - view.width],
  ];
  if (onScreen === 0) {
    const gaps = edges.filter(([, , gap]) => gap >= 0).map(([direction, , gap]) => {
      const distance = world ? number(gap) + ' ' + (capture.world?.unit ?? 'px') : number(gap * 100) + '%';
      return { direction, distance };
    });
    const text = world
      ? gaps.map(({ direction, distance }, i) => distance + ' ' + (i === gaps.length - 1 ? beside(direction) : direction)).join(' and ') + ' the screen'
      : gaps.map(({ direction, distance }) => beside(direction) + ' the screen by ' + distance + ' of its ' + (side(direction) ? 'width' : 'height')).join(' and ');
    return { state: 'outside the view', text, gaps, covered, visible: 0, ...geometry };
  }
  const clipped = edges.filter(([, margin]) => margin < 0).map(([direction]) => beside(direction) + ' the screen');
  if (covered === undefined) {
    const note = 'cover not reported';
    if (onScreen === 1) return { state: 'inside the view', text: note, ...geometry };
    return { state: 'partly inside the view',
      text: number(onScreen * 100) + '% inside the view, the rest ' + clipped.join(' and ') + ' · ' + note, ...geometry };
  }
  const visible = onScreen * (1 - covered);
  const drawing = { ...geometry, visible, covered };
  if (covered >= 0.999) return { state: 'fully covered', text: 'covered on screen', ...drawing };
  // The 0.1% tolerance is for reported cover only; a rectangle that sticks out of the view is never fully drawn.
  if (onScreen === 1 && visible >= 0.999) return { state: 'fully drawn', text: 'on screen', ...drawing };
  if (covered) clipped.push('covered');
  return { state: 'partly drawn', text: number(visible * 100) + '% drawn, the rest ' + clipped.join(' and '), ...drawing };
}

/** Walk the two sorted streams together, observing both changes when their times coincide. */
export function nextFullReport(capture         , track             , t        , target            , before = Infinity)                {
  const camera = track.space === 'world' ? capture.camera ?? [] : [];
  let i = afterTime(camera, t), j = afterTime(track.samples, t);
  while (i < camera.length || j < track.samples.length) {
    const next = Math.min(camera[i]?.t ?? Infinity, track.samples[j]?.t ?? Infinity);
    if (next >= before) break;
    while (camera[i]?.t === next) i++;
    while (track.samples[j]?.t === next) j++;
    const rect = track.samples[j - 1], view = track.space === 'world' ? camera[i - 1] : unitSquare;
    if (!rect || 'gone' in rect || !view) continue;
    const share = onScreenShare(rect, view);
    // As in verdictAt: the 0.1% tolerance is for reported cover only, so fully drawn needs the whole rectangle in view.
    if (target === 'fully inside the view' ? share === 1 : rect.covered !== undefined && share === 1 && 1 - rect.covered >= 0.999) return next - t;
  }
  return null;
}

export const notReported = 'not reported';

/** The full report a non-full verdict waits for: drawn where cover was reported, inside the view otherwise. */
export function fullTarget(verdict         )                    {
  if (verdict.state === 'fully drawn' || verdict.state === 'inside the view') return null;
  return verdict.covered === undefined ? 'fully inside the view' : 'fully drawn';
}

/** "fully drawn 0.9 s later" or "not fully drawn again in this capture"; delay in ms or null. */
export function timingText(target            , delay               )         {
  return delay === null ? 'not ' + target + ' again in this capture' : target + ' ' + seconds(delay) + ' later';
}

/** "landing: outside the view, 30 px below the screen, not fully drawn again in this capture", or "hook: not reported". */
export function reportSentence(name        , verdict                     , timing         )         {
  if (!verdict) return name + ': ' + notReported;
  return name + ': ' + verdict.state + ', ' + verdict.text + (timing ? ', ' + timing : '');
}

export function worldExtent(capture         )                         {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  function include(rect            ) {
    left = Math.min(left, rect.x); bottom = Math.min(bottom, rect.y);
    right = Math.max(right, rect.x + rect.width); top = Math.max(top, rect.y + rect.height);
  }
  for (const rect of capture.camera ?? []) include(rect);
  for (const track of capture.tracks ?? []) {
    if (track.space === 'world') for (const s of track.samples) if (!('gone' in s)) include(s);
  }
  if (left !== Infinity) return { x: left, y: bottom, width: right - left, height: top - bottom };
}

export function trackNames(a         , b          )           {
  return [...new Set([...(a.tracks ?? []), ...(b?.tracks ?? [])].map(track => track.name))];
}
