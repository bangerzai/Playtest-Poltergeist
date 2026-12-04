// Compares an original capture with a capture recorded while its inputs were replayed
// into another build. Pure: parsed captures in, plain data out. No browser, no I/O.
// See replay-compare.d.mts for the shapes and .kiro/specs/replay-into-build/ for the rules.

import { occurrence, ordinal } from '../../src/capture/timeline.ts';
import { sampleAt } from '../../src/capture/reported.ts';

/** The thresholds that decide each part. Requirements 2.13 to 2.17. */
export const THRESHOLDS = Object.freeze({
  markCloselyMs: 50, markDriftMs: 250,
  positionCloselyShare: 0.02, positionDriftShare: 0.10,
  inputCloselyMs: 25, inputDriftMs: 100,
  inputCloselyShare: 0.01, inputDriftShare: 0.05,
});

const CLOSELY = 'followed closely', DRIFT = 'followed with drift', NOT = 'did not follow';
const ORDER = [CLOSELY, DRIFT, NOT];
const PAIRED_KINDS = ['keydown', 'keyup', 'pointerdown', 'pointerup'];

const SCREEN_NOTE = 'Screen tracks are reported but not judged: a build that moves the camera changes screen positions by design.';
const INPUTS_ONLY_NOTE = 'Only inputs were compared: this shows the inputs arrived, not that the game did the same thing.';
const INJECTED_NOTE = 'The replay\'s recorder was injected by the replay command and reports no marks or tracked things of its own, so marks and tracked things are not compared.';

// ---------- small text helpers ----------

const round = (n, places) => Number(n.toFixed(places));
const ms = n => round(n, 1) + ' ms';
const signedMs = n => (n > 0 ? '+' : '') + ms(n);
const share = n => n.toFixed(3);
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const refText = ref => (ref.occurrence > 1 ? 'the ' + ordinal(ref.occurrence) + ' ' : '') + '\'' + ref.label + '\'';
const refCell = ref => ref.label + (ref.occurrence > 1 ? ' #' + ref.occurrence : '');
const inputText = input => input.kind + (input.key !== undefined ? ' ' + JSON.stringify(input.key) : '') + ' at ' + ms(input.t);
const worst = parts => parts.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), CLOSELY);

function refs(marks) {
  return marks.map((mark, i) => ({ label: mark.label, occurrence: occurrence(marks, i), t: mark.t }));
}
const sameRef = (a, b) => a.label === b.label && a.occurrence === b.occurrence;

// ---------- marks ----------

function compareMarks(original, replay) {
  const a = refs(original.marks), b = refs(replay.marks);
  const shared = a.map(ref => {
    const other = b.find(r => sameRef(r, ref));
    return {
      ref: { label: ref.label, occurrence: ref.occurrence },
      originalT: ref.t,
      replayT: other ? other.t : null,
      deltaMs: other ? other.t - ref.t : null,
    };
  });
  const onlyOriginal = a.filter(ref => !b.some(r => sameRef(r, ref)));
  const onlyReplay = b.filter(ref => !a.some(r => sameRef(r, ref)));
  return { shared, onlyOriginal, onlyReplay };
}

function largestMark(shared) {
  let best = null;
  for (const diff of shared) {
    if (diff.deltaMs === null) continue;
    if (!best || Math.abs(diff.deltaMs) > Math.abs(best.deltaMs)) best = diff;
  }
  return best;
}

function decideMarks(marks) {
  if (!marks.shared.length && !marks.onlyReplay.length) return null;
  const missing = marks.shared.some(d => d.replayT === null);
  const largest = Math.abs(largestMark(marks.shared)?.deltaMs ?? 0);
  if (missing || largest > THRESHOLDS.markDriftMs) return NOT;
  if (!marks.onlyReplay.length && largest <= THRESHOLDS.markCloselyMs) return CLOSELY;
  return DRIFT;
}

// ---------- tracks ----------

function compareTracks(original, replay, shared) {
  const both = shared.filter(d => d.replayT !== null);
  const diffs = [];
  for (const track of original.tracks ?? []) {
    const other = (replay.tracks ?? []).find(t => t.name === track.name);
    if (!other) continue;
    const world = track.space === 'world';
    const unit = world ? original.world?.unit ?? 'px' : 'canvas share';
    if (other.space !== track.space) {
      diffs.push({ name: track.name, space: track.space, unit, perMark: [], largest: null, judged: false,
        excludedReason: 'reported in ' + track.space + ' space in the original and ' + other.space + ' space in the replay' });
      continue;
    }
    let cameraless = false;
    const perMark = both.map(({ ref, originalT, replayT }) => {
      const a = sampleAt(track.samples, originalT), b = sampleAt(other.samples, replayT);
      const camera = world ? sampleAt(original.camera ?? [], originalT) : undefined;
      if (!a && !b) return { ref, worldDistance: null, viewShare: null, onlyIn: null, absentInBoth: true };
      if (world && !camera) cameraless = true;
      if (!a || !b) return { ref, worldDistance: null, viewShare: null, onlyIn: a ? 'original' : 'replay' };
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      if (!world) return { ref, worldDistance: null, viewShare: Math.max(dx, dy), onlyIn: null };
      return {
        ref, worldDistance: Math.hypot(dx, dy),
        viewShare: camera ? Math.max(dx / camera.width, dy / camera.height) : null, onlyIn: null,
      };
    });
    // A cameraless world track is ranked by world distance; everything else by view share.
    const key = world && cameraless ? 'worldDistance' : 'viewShare';
    let largest = null;
    for (const d of perMark) {
      if (d[key] === null) continue;
      if (!largest || d[key] > largest[key]) largest = { ref: d.ref, worldDistance: d.worldDistance, viewShare: d.viewShare };
    }
    const diff = { name: track.name, space: track.space, unit, perMark, largest, judged: world && !cameraless };
    if (!world) diff.excludedReason = 'screen track';
    else if (cameraless) diff.excludedReason = 'no camera reported';
    diffs.push(diff);
  }
  return diffs;
}

function positionFacts(diffs) {
  const judged = diffs.filter(d => d.judged);
  const entries = judged.flatMap(d => d.perMark.filter(m => !m.absentInBoth).map(m => ({ track: d, m })));
  const compared = entries.filter(e => e.m.onlyIn === null);
  const oneSided = entries.filter(e => e.m.onlyIn !== null);
  let largest = null;
  for (const e of compared) if (!largest || e.m.viewShare > largest.m.viewShare) largest = e;
  return { judged, entries, compared, oneSided, largest };
}

function decidePositions(diffs) {
  const { entries, oneSided, largest } = positionFacts(diffs);
  if (!entries.length) return null;
  if (oneSided.length) return NOT;
  const value = largest?.m.viewShare ?? 0;
  if (value <= THRESHOLDS.positionCloselyShare) return CLOSELY;
  if (value <= THRESHOLDS.positionDriftShare) return DRIFT;
  return NOT;
}

// ---------- inputs ----------

const sequenceKey = input => (input.kind.startsWith('key') ? input.kind + '\u0000' + (input.key ?? '') : input.kind);
function inputRef(input, index) {
  const ref = { index, t: input.t, kind: input.kind };
  if (input.key !== undefined) ref.key = input.key;
  return ref;
}

function compareInputs(original, replay) {
  const pending = new Map();
  replay.inputs.forEach((input, index) => {
    if (!PAIRED_KINDS.includes(input.kind)) return;
    const key = sequenceKey(input);
    if (!pending.has(key)) pending.set(key, []);
    pending.get(key).push({ input, index });
  });
  const used = new Map();
  const pairedByKind = Object.fromEntries(PAIRED_KINDS.map(kind => [kind, { paired: 0, inOriginal: 0 }]));
  const unmatchedOriginal = [];
  let largestTimeDeltaMs = 0, largestTimeDeltaAt = null, largestPointerViewShare = 0, largestPointerViewShareAt = null;
  original.inputs.forEach((input, index) => {
    if (!PAIRED_KINDS.includes(input.kind)) return;
    const key = sequenceKey(input);
    const k = used.get(key) ?? 0;
    used.set(key, k + 1);
    pairedByKind[input.kind].inOriginal++;
    const partner = pending.get(key)?.[k];
    if (!partner) { unmatchedOriginal.push(inputRef(input, index)); return; }
    pairedByKind[input.kind].paired++;
    const dt = Math.abs(partner.input.t - input.t);
    if (dt > largestTimeDeltaMs || !largestTimeDeltaAt) {
      if (dt > largestTimeDeltaMs) largestTimeDeltaMs = dt;
      largestTimeDeltaAt = inputRef(input, index);
    }
    if (input.kind.startsWith('pointer') && input.x !== undefined && input.y !== undefined
      && partner.input.x !== undefined && partner.input.y !== undefined) {
      const s = Math.max(Math.abs(partner.input.x - input.x), Math.abs(partner.input.y - input.y));
      if (s > largestPointerViewShare || !largestPointerViewShareAt) {
        if (s > largestPointerViewShare) largestPointerViewShare = s;
        largestPointerViewShareAt = inputRef(input, index);
      }
    }
  });
  const extraReplay = [];
  for (const [key, list] of pending) {
    for (const { input, index } of list.slice(used.get(key) ?? 0)) extraReplay.push(inputRef(input, index));
  }
  extraReplay.sort((a, b) => a.index - b.index);
  const moves = capture => capture.inputs.filter(i => i.kind === 'pointermove').length;
  return {
    pairedByKind, unmatchedOriginal, extraReplay,
    largestTimeDeltaMs, largestTimeDeltaAt, largestPointerViewShare, largestPointerViewShareAt,
    pointerMoveCounts: { original: moves(original), replay: moves(replay) },
  };
}

function decideInputs(inputs) {
  if (inputs.unmatchedOriginal.length) return NOT;
  const t = inputs.largestTimeDeltaMs, s = inputs.largestPointerViewShare;
  if (t <= THRESHOLDS.inputCloselyMs && s <= THRESHOLDS.inputCloselyShare) return CLOSELY;
  if (t <= THRESHOLDS.inputDriftMs && s <= THRESHOLDS.inputDriftShare) return DRIFT;
  return NOT;
}

const inputTotals = inputs => Object.values(inputs.pairedByKind)
  .reduce((sum, c) => ({ paired: sum.paired + c.paired, inOriginal: sum.inOriginal + c.inOriginal }), { paired: 0, inOriginal: 0 });

// ---------- the overall line ----------

function marksClause(marks) {
  const found = marks.shared.filter(d => d.replayT !== null).length;
  const parts = ['marks ' + marks.part + ': ' + found + ' of ' + marks.shared.length + ' original marks found in the replay'];
  const missing = marks.shared.filter(d => d.replayT === null);
  if (missing.length) parts.push('missing ' + missing.map(d => refText(d.ref)).join(', '));
  if (marks.onlyReplay.length) parts.push(marks.onlyReplay.length + ' only in the replay (' + marks.onlyReplay.map(refText).join(', ') + ')');
  const largest = largestMark(marks.shared);
  if (largest) parts.push('largest difference ' + ms(Math.abs(largest.deltaMs)) + ' at ' + refText(largest.ref));
  return parts.join(', ') + ' (closely: none missing or extra and at most ' + THRESHOLDS.markCloselyMs
    + ' ms; drift: none missing and at most ' + THRESHOLDS.markDriftMs + ' ms)';
}

function positionsClause(tracks, originalMarkCount) {
  const { judged, compared, oneSided, largest } = positionFacts(tracks.diffs);
  const denominator = judged.length * originalMarkCount;
  const parts = ['positions ' + tracks.part + ': ' + compared.length + ' of ' + denominator + ' positions compared ('
    + plural(judged.length, 'judged world track') + ' × ' + plural(originalMarkCount, 'original mark') + ')'];
  if (oneSided.length) parts.push(oneSided.length + ' reported in one capture only ('
    + oneSided.map(e => e.track.name + ' at ' + refText(e.m.ref) + ' only in the ' + e.m.onlyIn).join(', ') + ')');
  if (largest) parts.push('largest difference ' + share(largest.m.viewShare) + ' of the original camera view ('
    + round(largest.m.worldDistance, 2) + ' ' + largest.track.unit + ') for ' + largest.track.name + ' at ' + refText(largest.m.ref));
  return parts.join(', ') + ' (closely: at most ' + THRESHOLDS.positionCloselyShare + '; drift: at most '
    + THRESHOLDS.positionDriftShare + '; any judged track in one capture only did not follow)';
}

function inputsClause(inputs) {
  const { paired, inOriginal } = inputTotals(inputs);
  const parts = ['inputs ' + inputs.part + ': ' + paired + ' of ' + inOriginal + ' key and pointer button inputs paired'];
  if (inputs.unmatchedOriginal.length) parts.push(inputs.unmatchedOriginal.length + ' with no partner (first: '
    + inputText(inputs.unmatchedOriginal[0]) + ')');
  parts.push('largest time difference ' + ms(inputs.largestTimeDeltaMs)
    + (inputs.largestTimeDeltaAt ? ' at the original ' + inputText(inputs.largestTimeDeltaAt) : ''));
  parts.push('largest pointer difference ' + share(inputs.largestPointerViewShare) + ' of the canvas'
    + (inputs.largestPointerViewShareAt ? ' at the original ' + inputText(inputs.largestPointerViewShareAt) : ''));
  return parts.join(', ') + ' (closely: all paired, at most ' + THRESHOLDS.inputCloselyMs + ' ms and '
    + THRESHOLDS.inputCloselyShare + '; drift: all paired, at most ' + THRESHOLDS.inputDriftMs + ' ms and '
    + THRESHOLDS.inputDriftShare + ')';
}

// ---------- compare ----------

/** @type {import('./replay-compare.d.mts').compareReplay} */
export function compareReplay(original, replay, options = {}) {
  const injected = options.injected === true;
  const markLists = compareMarks(original, replay);
  const marks = { ...markLists, part: injected ? null : decideMarks(markLists) };
  const diffs = compareTracks(original, replay, markLists.shared);
  const tracks = { diffs, originalCount: (original.tracks ?? []).length, part: injected ? null : decidePositions(diffs) };
  if (injected) {
    marks.notReported = plural(original.marks.length, 'original mark') + ' not reported: the injected recorder reports no marks of its own';
    tracks.notReported = plural((original.tracks ?? []).length, 'original tracked thing') + ' not reported: the injected recorder reports no tracked things of its own';
  }
  const inputDiff = compareInputs(original, replay);
  const inputs = { ...inputDiff, part: decideInputs(inputDiff) };

  const decided = [marks.part, tracks.part, inputs.part].filter(p => p !== null);
  const verdict = worst(decided);
  const inputsOnly = marks.part === null && tracks.part === null;

  const clauses = [];
  if (marks.part) clauses.push(marksClause(marks));
  if (tracks.part) clauses.push(positionsClause(tracks, original.marks.length));
  clauses.push(inputsClause(inputs));
  const excluded = diffs.filter(d => !d.judged);
  if (!injected && excluded.length)
    clauses.push('not judged: ' + excluded.map(d => d.name + ' (' + d.excludedReason + ')').join(', '));
  let line = verdict + ': ' + clauses.join('; ') + '.';
  if (injected) line += ' ' + INJECTED_NOTE;
  if (inputsOnly) line += ' ' + INPUTS_ONLY_NOTE;

  const notes = [
    'Original: a recorded capture of ' + original.game + ' build ' + original.build
      + (options.originalFile ? ' (' + options.originalFile + ')' : '') + ', started ' + original.startedAt
      + '; the player is not recorded in the file.',
    'Replay: a separate scripted run of the original\'s inputs in headless Chrome'
      + (options.page ? ' into ' + options.page : '') + ', recorded as ' + replay.game + ' build ' + replay.build
      + ', started ' + replay.startedAt + '. It is not the original play.',
  ];
  if (injected) notes.push(INJECTED_NOTE);
  if (diffs.some(d => d.space === 'screen')) notes.push(SCREEN_NOTE);
  if (inputsOnly) notes.push(INPUTS_ONLY_NOTE);

  return {
    verdict, line, marks, tracks, inputs, injected, inputsOnly,
    thresholds: { ...THRESHOLDS },
    provenance: {
      original: { game: original.game, build: original.build, startedAt: original.startedAt, file: options.originalFile ?? null },
      replay: { game: replay.game, build: replay.build, page: options.page ?? null, startedAt: replay.startedAt },
      note: notes.join(' '),
    },
  };
}

// ---------- table ----------

function grid(rows) {
  const widths = rows[0].map((_, c) => Math.max(...rows.map(r => String(r[c]).length)));
  return rows.map(r => '  ' + r.map((cell, c) => String(cell).padEnd(widths[c])).join('  ').trimEnd());
}

/** @type {import('./replay-compare.d.mts').formatComparisonTable} */
export function formatComparisonTable(comparison) {
  const { marks, tracks, inputs, provenance } = comparison;
  const out = [];
  out.push('Replay comparison: ' + provenance.original.game + ' build ' + provenance.original.build
    + (provenance.original.file ? ' (' + provenance.original.file + ')' : '')
    + ' replayed into build ' + provenance.replay.build + (provenance.replay.page ? ' (' + provenance.replay.page + ')' : ''));
  out.push('The replay is a separate scripted run of the original\'s inputs, not the original play.');
  out.push('');

  const found = marks.shared.filter(d => d.replayT !== null).length;
  out.push('Marks: ' + found + ' of ' + marks.shared.length + ' original marks found in the replay'
    + (marks.part ? ' · ' + marks.part : ' · not judged'));
  if (marks.notReported) out.push('  ' + marks.notReported);
  if (marks.shared.length) {
    out.push(...grid([['mark', 'original', 'replay', 'difference'],
      ...marks.shared.map(d => [refCell(d.ref), ms(d.originalT), d.replayT === null ? 'missing' : ms(d.replayT),
        d.deltaMs === null ? '-' : signedMs(d.deltaMs)])]));
  }
  if (marks.onlyReplay.length)
    out.push('  only in the replay: ' + marks.onlyReplay.map(r => refCell(r) + ' at ' + ms(r.t)).join(', '));
  out.push('');

  out.push('Tracked things: ' + tracks.diffs.length + ' of ' + tracks.originalCount + ' original tracked things also in the replay'
    + (tracks.part ? ' · ' + tracks.part : ' · not judged'));
  if (tracks.notReported) out.push('  ' + tracks.notReported);
  if (tracks.diffs.length) {
    out.push(...grid([['name', 'space', 'largest distance', 'largest view share', 'at mark', 'one-sided', 'judged'],
      ...tracks.diffs.map(d => [d.name, d.space,
        d.largest?.worldDistance != null ? round(d.largest.worldDistance, 2) + ' ' + d.unit : '-',
        d.largest?.viewShare != null ? share(d.largest.viewShare) : '-',
        d.largest ? refCell(d.largest.ref) : '-',
        d.perMark.filter(m => m.onlyIn !== null).length + ' of ' + d.perMark.length,
        d.judged ? 'yes' : 'no (' + d.excludedReason + ')'])]));
  }
  out.push('');

  const totals = inputTotals(inputs);
  out.push('Inputs: ' + totals.paired + ' of ' + totals.inOriginal + ' key and pointer button inputs paired · ' + inputs.part);
  out.push('  ' + Object.entries(inputs.pairedByKind).map(([kind, c]) => kind + ' ' + c.paired + ' of ' + c.inOriginal).join(' · '));
  out.push('  with no partner ' + inputs.unmatchedOriginal.length + ' of ' + totals.inOriginal
    + ' · extra in the replay ' + inputs.extraReplay.length);
  out.push('  pointermove (not paired): original ' + inputs.pointerMoveCounts.original + ', replay ' + inputs.pointerMoveCounts.replay);
  out.push('  largest time difference ' + ms(inputs.largestTimeDeltaMs)
    + ' · largest pointer difference ' + share(inputs.largestPointerViewShare) + ' of the canvas');
  out.push('');

  out.push('Verdict: ' + comparison.line);
  out.push('');
  out.push(provenance.note);
  return out.join('\n');
}
