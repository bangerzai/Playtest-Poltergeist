/** The Belfry Drop, revision B1: static geometry. World pixels, y grows downward. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const BELFRY_REVISION = 'B1';
export const BELFRY_CASE_ID = 'belfry-drop';
export const WORLD = { width: 1280, height: 720 };
export const VIEWPORT = { width: 640, height: 360 };
export const TICK_RATE = 30;

/** Upper floor (start) and the lower landing; the pillar closes the room on the right. */
export const UPPER_FLOOR: Box = { x: 0, y: 300, w: 700, h: 420 };
export const LANDING: Box = { x: 860, y: 460, w: 240, h: 260 };
export const PILLAR: Box = { x: 1100, y: 0, w: 180, h: 720 };
export const SOLIDS: readonly Box[] = [UPPER_FLOOR, LANDING, PILLAR];

export const START = { x: 120, y: 300 };
/** Player box: feet-centre position; 16 wide, 22 tall. */
export const PLAYER = { halfWidth: 8, height: 22 };

export const RUN_SPEED = 4;
export const JUMP_SPEED = 9;
export const GRAVITY = 0.5;
export const MAX_FALL = 12;
/** Feet below this y means the player fell out of the room. */
export const FALL_OUT_Y = WORLD.height;
/** Ticks recorded after landing before the run ends on its own. */
export const SETTLE_TICKS = 20;
/** Hard stop so a recording stays bounded (5 minutes at 30 Hz). */
export const MAX_TICKS = 9000;

/** Recorded-camera framing: where the camera puts the player's feet while grounded. */
export const CAMERA_GROUND_OFFSET = 260;
/** Airborne: the camera only follows downward once the feet pass this far into the frame. */
export const CAMERA_FALL_MARGIN = 300;
/** Camera-fix preview: how much lower the proposed framing sits at the same tick. */
export const PROPOSED_CAMERA_DROP = 100;
