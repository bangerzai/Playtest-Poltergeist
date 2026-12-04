/** One way back to the start (?mode=judge) on every screen: the name at the top and a Home link beside it. */
import { isJudgeMode, isPlaytestMode, isReviewerMode } from '../recording';
import '../styles/home.css';

/** Relative, like the app's other links, so it works under any base path. */
export const HOME_HREF = '?mode=judge';
export const HOME_BAR_ID = 'home-bar';
export const HOME_LINK_ID = 'home-link';

/** Playtest mode and reviewer mode without judge mode are for a person testing the room: no way out is offered. */
export function homeShown(search: string): boolean {
  return !isPlaytestMode(search) && !(isReviewerMode(search) && !isJudgeMode(search));
}

/**
 * Makes the page's <h1> a link to the start and puts a Home link beside it, in one bar.
 * Call once, before any screen is built. Returns the Home link, or null when this mode has none.
 */
export function mountHome(search: string, doc: Document = document): HTMLAnchorElement | null {
  if (!homeShown(search)) return null;
  const existing = doc.getElementById(HOME_LINK_ID);
  if (existing instanceof HTMLAnchorElement) return existing;
  const name = doc.querySelector('main h1');
  if (!name) return null;
  const bar = doc.createElement('div');
  bar.id = HOME_BAR_ID;
  bar.className = 'home-bar';
  const wordmark = doc.createElement('a');
  wordmark.className = 'home-name';
  wordmark.href = HOME_HREF;
  wordmark.append(...Array.from(name.childNodes));
  name.append(wordmark);
  const home = doc.createElement('a');
  home.id = HOME_LINK_ID;
  home.className = 'home-link';
  home.href = HOME_HREF;
  home.textContent = 'Home';
  name.before(bar);
  bar.append(name, home);
  return home;
}

/** Marks Home as the current page while the start screen (the scripted Belfry replay) is showing. */
export function setHomeCurrent(current: boolean, doc: Document = document): void {
  const home = doc.getElementById(HOME_LINK_ID);
  if (!home) return;
  if (current) home.setAttribute('aria-current', 'page');
  else home.removeAttribute('aria-current');
}
