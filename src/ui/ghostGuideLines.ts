/**
 * The ghost's four first-visit lines. `text` is shown; `spoken` is read aloud from
 * `public/voice/<id>.mp3`. Control names match the labels on the Belfry replay screen.
 */
export interface GuideLine {
  readonly id: string;
  readonly text: string;
  readonly spoken: string;
}

export const GUIDE_LINES: readonly GuideLine[] = [
  {
    id: 'guide-1',
    text: 'I’m the ghost of this playtest. Press Play, or drag me along the timeline, and I’ll walk the route again.',
    spoken: 'I’m the ghost of this playtest. Press Play, or drag me along the timeline, and I’ll walk the route again.',
  },
  {
    id: 'guide-2',
    text: 'Stop at Takeoff. Look at the player’s view at that moment. The landing isn’t in it.',
    spoken: 'Stop at Takeoff. Look at the player’s view at that moment. The landing isn’t in it.',
  },
  {
    id: 'guide-3',
    text: 'Press Compare cameras. Same ghost, same moment, one change.',
    spoken: 'Press Compare cameras. Same ghost, same moment, one change.',
  },
  {
    id: 'guide-4',
    text: 'That’s the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run.',
    spoken: 'That’s the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run.',
  },
];

/**
 * Step 3 when the comparison is already open (Compare cameras reads Back to ghost trail). It asks for no press.
 * Not a fifth step: it replaces step 3's line while the comparison is open.
 */
export const GUIDE_STEP_3_OPEN: GuideLine = {
  id: 'guide-3-open',
  text: 'The comparison is open. Same ghost, same moment, one change.',
  spoken: 'Same ghost, same moment, one change.',
};
