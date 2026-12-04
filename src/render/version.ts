/** Presentation versions (Requirement 13). 1 is the original art; 2 is the redesigned art. */
export const PRESENTATION_VERSIONS: readonly number[] = [1, 2];
export const ORIGINAL_PRESENTATION_VERSION = 1;
export const CURRENT_PRESENTATION_VERSION = 2;

/** Structural, so src/render does not import src/recording. */
export interface HasPresentationVersion {
  presentationVersion?: number;
}

/** A missing presentationVersion means version 1. Validation has already rejected unsupported values. */
export function resolvePresentationVersion(recording: HasPresentationVersion): number {
  return recording.presentationVersion ?? ORIGINAL_PRESENTATION_VERSION;
}
