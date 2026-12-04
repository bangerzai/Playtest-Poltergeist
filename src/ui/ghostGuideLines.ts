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
    text: 'Press Compare cameras, then Lower camera. Same ghost, same moment, one change.',
    spoken: 'Press Compare cameras, then Lower camera. Same ghost, same moment, one change.',
  },
  {
    id: 'guide-4',
    text: 'That’s the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run.',
    spoken: 'That’s the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run.',
  },
];
