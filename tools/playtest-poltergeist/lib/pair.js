// Generated from src/capture/pair.ts by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: node tools/playtest-poltergeist/build-lib.mjs
                                                     
import { captureLength, occurrence, ordinal, seconds } from './timeline.js';

/** Aspect ratios within 1% count as the same shape; the two frames can then be shown at the same size. */
export function sameShape(a         , b         )          {
  const ra = a.size.width / a.size.height, rb = b.size.width / b.size.height;
  return Math.abs(ra - rb) <= 0.01 * Math.max(ra, rb);
}

export function shapeMismatch(a         , b         )         {
  return `I won’t pair these. Build A’s frames are ${a.size.width}×${a.size.height} and build B’s are `
    + `${b.size.width}×${b.size.height}, so the same spot would sit in different places. Record both with the same canvas shape.`;
}

                                                              
                         
                                                                                   
             
             
                                                                         
                         
                                                      
                 
                                                                            
                 
                   
 

function nth(marks               , ref         )                          {
  let n = 0;
  for (const mark of marks) if (mark.label === ref.label && ++n === ref.occurrence) return mark;
  return undefined;
}

function quoted(ref         )         {
  return (ref.occurrence > 1 ? 'the ' + ordinal(ref.occurrence) + ' ' : '') + '\'' + ref.label + '\'';
}

/** Whether any mark of A, by label and occurrence, is also in B. */
export function sharesAMark(a         , b         )          {
  return a.marks.some((m, i) => nth(b.marks, { label: m.label, occurrence: occurrence(a.marks, i) }) !== undefined);
}

/**
 * The moment in build B that matches time `tA` in build A.
 * Anchored on the latest mark in A at or before tA whose nth occurrence B also has; otherwise the same elapsed time.
 */
export function matchMoment(a         , b         , tA        )         {
  let anchor                 = null, aMark                         , bMark                         ;
  for (let i = a.marks.length - 1; i >= 0; i--) {
    if (a.marks[i].t > tA) continue;
    const ref = { label: a.marks[i].label, occurrence: occurrence(a.marks, i) };
    const other = nth(b.marks, ref);
    if (other) { anchor = ref; aMark = a.marks[i]; bMark = other; break; }
  }
  const offset = anchor ? tA - aMark .t : tA;
  const wanted = anchor ? bMark .t + offset : tA;
  const endB = captureLength(b);
  const ended = wanted > endB;
  const tB = Math.min(wanted, endB);
  const clauseB = ended ? `build B ended after ${seconds(endB)} and holds its last frame` : `build B after ${seconds(tB)}`;
  let sentence        ;
  if (anchor && seconds(offset) === seconds(0))
    sentence = `Both at ${quoted(anchor)}: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (anchor)
    sentence = `Both ${seconds(offset)} after ${quoted(anchor)}: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (ended)
    sentence = `Same elapsed time, no shared mark yet: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (sharesAMark(a, b))
    sentence = `Same elapsed time, no shared mark yet: both after ${seconds(tA)}.`;
  else
    sentence = `No mark in both captures, so I match elapsed time: both after ${seconds(tA)}.`;
  return { tA, tB, anchor, offset, ended, sentence };
}
