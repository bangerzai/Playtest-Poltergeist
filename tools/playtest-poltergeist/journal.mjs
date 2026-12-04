import {readFile, realpath, stat} from "node:fs/promises";
import path from "node:path";

function inside(root, file) {
  const rel = path.relative(root, file);
  if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error("Choose a recording inside this game workspace.");
  }
  return rel.split(path.sep).join("/");
}

export async function sourceFile(root, relativePath, maxBytes) {
  if (path.isAbsolute(relativePath)) throw new Error("Use a workspace-relative path.");
  const lexical = path.resolve(root, relativePath);
  inside(root, lexical);
  const file = await realpath(lexical);
  const name = inside(root, file);
  const attributes = await stat(file);
  if (!attributes.isFile() || attributes.size > maxBytes) throw new Error("Unsupported recording file or size.");
  return {file, name};
}

export async function loadRun(root, journal) {
  if (path.basename(journal) !== "gestures.json") throw new Error("Choose a gestures.json recording.");
  const {file, name} = await sourceFile(root, journal, 4 * 1024 * 1024);
  const rows = JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
  if (!Array.isArray(rows) || !rows.length) throw new Error("The recording has no journal rows.");
  let step = -1, gesture = -1;
  for (const row of rows) {
    if (!Number.isSafeInteger(row?.step) || row.step <= step || !Number.isSafeInteger(row.gesture) ||
        row.gesture < Math.max(0,gesture) || typeof row.touch?.type !== "string" ||
        typeof row.eligibleMiss !== "boolean" || typeof row.newAttachment !== "boolean") {
      throw new Error("The recording needs ordered TideWire touch journal rows with steps, gestures and recorded outcomes.");
    }
    step = row.step; gesture = row.gesture;
  }
  return {name, rows};
}

export async function findFrame(root, journal, step) {
  for (const ext of ["jpg", "png", "jpeg"]) {
    const name = path.posix.join(path.posix.dirname(journal), String(step).padStart(3,"0") + "." + ext);
    try {
      const frame = await sourceFile(root,name,4*1024*1024);
      return {...frame, mimeType: ext === "png" ? "image/png" : "image/jpeg"};
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return null;
}

async function describe(root, run, row) {
  if (!row) return null;
  const image = await findFrame(root, run.name, row.step);
  return {
    step: row.step, gesture: row.gesture, input: row.touch.type, control: row.control ?? null,
    priorMessage: row.priorMessage || "", screenMessage: row.screenMessage || "",
    recordedIntention: row.touch.note || null, frame: image?.name ?? null
  };
}

export async function reviewRun(root, journal, window = 8) {
  const run = await loadRun(root, journal);
  const first = run.rows.find(row => row.eligibleMiss);
  const next = first && run.rows.find(row => row.step > first.step && row.gesture > first.gesture);
  const attached = first && run.rows.find(row => row.step > first.step && row.newAttachment);
  const gap = attached ? attached.gesture - first.gesture : null;
  return {
    journal: run.name, windowGestures: window, firstMiss: await describe(root,run,first),
    nextInput: await describe(root,run,next), firstAttachmentAfterMiss: await describe(root,run,attached),
    gesturesToRecovery: gap, observedWithinWindow: first ? gap !== null && gap <= window : null,
    everAttached: run.rows.some(row => row.newAttachment),
    gesturesObservedAfterMiss: first ? run.rows.at(-1).gesture - first.gesture : null
  };
}

export async function reviewStudy(root, recordings, window) {
  const seen = new Set(), groups = new Map(), rows = [];
  for (const {arm,journal} of recordings) {
    const run = await reviewRun(root,journal,window);
    if (seen.has(run.journal)) throw new Error("A journal may appear only once in a study.");
    seen.add(run.journal);
    const summary = groups.get(arm) ?? {runs:0,eligibleFirstMisses:0,observedWithinWindow:0,everAttached:0};
    summary.runs++;
    if (run.firstMiss) summary.eligibleFirstMisses++;
    if (run.observedWithinWindow) summary.observedWithinWindow++;
    if (run.everAttached) summary.everAttached++;
    groups.set(arm,summary);
    rows.push({arm,journal:run.journal,missStep:run.firstMiss?.step??null,nextInputStep:run.nextInput?.step??null,
      attachmentStep:run.firstAttachmentAfterMiss?.step??null,gesturesToRecovery:run.gesturesToRecovery,
      gesturesObservedAfterMiss:run.gesturesObservedAfterMiss,observedWithinWindow:run.observedWithinWindow});
  }
  return {windowGestures:window,groups:Object.fromEntries(groups),recordings:rows};
}
