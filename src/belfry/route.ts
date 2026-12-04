import { isJudgeMode, isPlaytestMode, isReviewerMode } from '../recording';

/** Named rooms and shared replay links keep working when the featured case changes. */
export function caseFor(search: string): 'lantern' | 'belfry' | 'foyer' {
  const query = new URLSearchParams(search);
  if (isPlaytestMode(search) || query.getAll('case').includes('foyer')) return 'foyer';
  if (isReviewerMode(search) && !isJudgeMode(search)) return 'foyer';
  if (query.get('case') === 'belfry' || query.get('replay') === 'belfry') return 'belfry';
  if (!query.has('case') && !query.has('replay') && !query.has('play') && (!search || isJudgeMode(search))) return 'belfry';
  return 'lantern';
}
