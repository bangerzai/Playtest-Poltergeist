/** "How to record your own game": one address and one sentence for every place a person records. */
import { homeShown } from './home';

/** The section on the capture screen that explains the recorder. */
export const OWN_GAME_ID = 'capture-own-game';
/** Relative, like the app's other links, so it works under any base path. */
export const OWN_GAME_HREF = '?mode=judge&replay=capture#' + OWN_GAME_ID;
export const OWN_GAME_QUESTION = 'Want to record your own game?';
export const OWN_GAME_LINK = 'See how';

/**
 * The quiet line that ends a play screen: "Want to record your own game? See how."
 * Null where the screen offers no way out (a playtest for someone testing the room), as with Home.
 */
export function ownGameNote(linkId: string, search: string = location.search): HTMLParagraphElement | null {
  if (!homeShown(search)) return null;
  const note = document.createElement('p');
  note.className = 'own-game-note';
  const link = document.createElement('a');
  link.id = linkId;
  link.href = OWN_GAME_HREF;
  link.textContent = OWN_GAME_LINK;
  note.append(OWN_GAME_QUESTION + ' ', link, '.');
  return note;
}
