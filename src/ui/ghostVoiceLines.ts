/**
 * The ghost's spoken lines. One short clip per error or empty-state message, stored as
 * `public/voice/<id>.mp3`. `match` finds the message in the text the page shows, and `spoken`
 * is what the clip says: the same line without runtime values such as tick numbers.
 * Status lines that change during ordinary use are left silent on purpose.
 */
export interface GhostLine {
  readonly id: string;
  readonly match: RegExp;
  readonly spoken: string;
}

export const GHOST_LINES: readonly GhostLine[] = [
  { id: 'compare-load', match: /The screenshot comparison slipped my grasp/, spoken: "The screenshot comparison slipped my grasp. Reload and I'll fetch it." },
  { id: 'pair-size', match: /I can[’']t line these up/, spoken: "I can't line these up. Choose screenshots with the same width and height in pixels." },
  { id: 'pair-frames', match: /Those frames eluded me/, spoken: 'Those frames eluded me. Select the moment to try again.' },
  { id: 'pair-format', match: /I read PNG, JPEG or WebP/, spoken: 'I read PNG, JPEG or WebP. Pick one of those.' },
  { id: 'pair-image', match: /One image eludes me/, spoken: 'One image eludes me. Pick another pair.' },
  { id: 'lens-blank', match: /I drew a blank/, spoken: 'I drew a blank. Reload.' },
  { id: 'lens-save', match: /No save\. Try Save comparison image/, spoken: 'No save. Try Save comparison image.' },
  { id: 'image-draw', match: /I can[’']t draw this image here/, spoken: "I can't draw this image here. Try another browser." },
  { id: 'image-png', match: /No PNG\. Retry Save comparison image/, spoken: 'No PNG. Retry Save comparison image.' },
  { id: 'study-load', match: /Those recordings eluded me/, spoken: 'Those recordings eluded me. Try again.' },
  { id: 'save-blocked', match: /Local storage blocked my save/, spoken: 'Local storage blocked my save. Use Replay my run.' },
  { id: 'save-slipped', match: /My save slipped/, spoken: 'My save slipped. Try Haunt my run.' },
  { id: 'before-liftoff', match: /This run ended before liftoff/, spoken: 'This run ended before liftoff. Follow my trail, or choose Record a playtest.' },
  { id: 'no-runs', match: /No runs tucked away here/, spoken: 'No runs tucked away here. Use Import a recording.' },
  { id: 'runs-unreadable', match: /I can[’']t read this device[’']s runs/, spoken: "I can't read this device's runs. Try another browser profile." },
  { id: 'import-empty', match: /Empty file\. Bring me a saved JSON run/, spoken: 'Empty file. Bring me a saved JSON run.' },
  { id: 'import-unreadable', match: /I can[’']t read that file/, spoken: "I can't read that file. Pick another." },
  { id: 'import-invalid', match: /Bring me a valid JSON run/, spoken: 'Bring me a valid JSON run.' },
  { id: 'import-store', match: /I can[’']t store this run/, spoken: "I can't store this run. Try a fresh browser profile." },
  { id: 'run-not-saved', match: /I couldn[’']t save this run here/, spoken: "I couldn't save this run here. Use Export run as JSON." },
  { id: 'export-failed', match: /I couldn[’']t export it/, spoken: "I couldn't export it. Retry Export run as JSON." },
  { id: 'play-revision', match: /I can[’']t play this run here/, spoken: "I can't play this run here. Open it in a build with its room revision." },
  { id: 'play-missing', match: /I can[’']t play this run\. The first missing frame/, spoken: "I can't play this run. Pick a complete recording." },
  { id: 'tick-range', match: /Give me a whole number from/, spoken: 'Give me a whole number within the run.' },
  { id: 'compare-revision', match: /I need a match for Ghost/, spoken: 'I need a match for Ghost one. Pick a run from the same revision.' },
  { id: 'no-covered-pair', match: /I found no frame pair where the drawn key becomes fully covered/, spoken: 'I found no frame pair where the drawn key becomes fully covered. Try another run.' },
  { id: 'view-undrawable', match: /I can[’']t draw this view/, spoken: "I can't draw this view. Try another tick." },
  { id: 'no-shared', match: /I found no shared position|I found no spot where one run drew the key fully/, spoken: 'I found no shared position. Inspect each ghost in turn.' },
  { id: 'compare-unavailable', match: /I can[’']t compare this run/, spoken: "I can't compare this run. Pick a complete run from this build's revisions." },
  { id: 'tick-undrawable', match: /I can[’']t draw tick \d+/, spoken: "I can't draw that tick. Your run is still here. Try another tick." },
  { id: 'no-movement', match: /I saw no movement/, spoken: 'I saw no movement in that run. Try another run.' },
];

/** The spoken line for a piece of page text, or null when the text is not one of the ghost's messages. */
export function ghostLineFor(text: string): GhostLine | null {
  for (const line of GHOST_LINES) if (line.match.test(text)) return line;
  return null;
}
