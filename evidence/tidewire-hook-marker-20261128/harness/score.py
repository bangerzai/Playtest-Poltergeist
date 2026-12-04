"""Score the six runs. Same event rules as the 26 November study's score.py, plus the secondary measures."""
import json
import sys
from pathlib import Path

here = Path(__file__).parent
arms = {'Moss': 'control', 'Tarn': 'control', 'Vale': 'control', 'Pike': 'treatment', 'Rill': 'treatment', 'Sedge': 'treatment',
        'Alder': 'control', 'Birch': 'control', 'Cairn': 'control', 'Dune': 'treatment2', 'Esker': 'treatment2', 'Fell': 'treatment2'}
WINDOW = 8


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line]


def loadplayer(name):
    roots = sorted((here / 'sessions').glob('persona-*/' + name.lower()))
    if not roots:
        return None
    root = roots[-1]
    journal = rows(root / 'journal.jsonl')
    obs = {r['step']: r for r in rows(root / 'observer.jsonl')}
    records = []
    for i, entry in enumerate(journal):
        o = obs[entry['step']]
        previous = obs[journal[i - 1]['step']] if i else {}
        action = entry['action']
        hit = o.get('hit') or {}
        records.append({
            'step': int(entry['step']), 'gesture': entry['usedGestures'], 'activeMs': entry['usedActiveMs'], 'input': action,
            'hit': hit.get('label') or hit.get('id'), 'priorCue': previous.get('cue') or '', 'afterCue': o.get('cue') or '',
            'action': o.get('action'), 'carrying': o.get('attached'), 'aboard': o.get('deckCargo'), 'mode': o.get('mode'), 'seed': o.get('seed'),
            'miss': action['type'] == 'tap' and hit.get('id') == 'touch-hook' and not previous.get('attached') and o.get('action') == 'out-of-reach',
            'attach': not previous.get('attached') and bool(o.get('attached')),
            'release': bool(previous.get('attached')) and not o.get('attached') and o.get('action') == 'released',
        })
    missed = [r for r in records if r['miss']]
    got = [r for r in records if r['attach']]
    first = missed[0] if missed else None
    first_attach = got[0] if got else None
    after = next((r for r in got if first and r['step'] > first['step']), None)
    gap = (after['gesture'] - first['gesture']) if first and after else None
    missed_before = [r for r in missed if not first_attach or r['step'] < first_attach['step']]
    finish = here / ('finish-' + name.lower() + '.txt')
    return {
        'name': name, 'arm': arms[name], 'totalGestures': records[-1]['gesture'], 'activeMs': records[-1]['activeMs'],
        'mode': next((r['mode'] for r in records if r['mode']), None), 'seed': next((r['seed'] for r in records if r['seed']), None),
        'eligibleMissSteps': [r['step'] for r in missed], 'attachSteps': [r['step'] for r in got],
        'firstMissGesture': first['gesture'] if first else None,
        'firstAttachGesture': first_attach['gesture'] if first_attach else None,
        'missesBeforeFirstAttach': len(missed_before),
        'attachedWithoutMiss': bool(first_attach) and not missed_before,
        'firstMissToAttachGestures': gap,
        'recoveredWithinWindow': (gap is not None and gap <= WINDOW) if first and (not first_attach or first['step'] < first_attach['step']) else None,
        'releaseSteps': [r['step'] for r in records if r['release']], 'aboardEnd': records[-1]['aboard'],
        'finish': finish.read_text(encoding='utf-8-sig') if finish.exists() else None, 'records': records,
    }


if __name__ == '__main__':
    done = [x for n in arms if (x := loadplayer(n))]
    (here / 'scored-events.json').write_text(json.dumps(done, indent=2, ensure_ascii=False) + '\n', encoding='utf8')
    for p in done:
        print(p['name'], p['arm'], 'gestures', p['totalGestures'], 'miss steps', p['eligibleMissSteps'], 'attach steps', p['attachSteps'],
              '| first attach at gesture', p['firstAttachGesture'], '| misses before', p['missesBeforeFirstAttach'],
              '| miss->attach', p['firstMissToAttachGestures'], '| within 8', p['recoveredWithinWindow'], '| no-miss attach', p['attachedWithoutMiss'],
              '| releases', p['releaseSteps'], '| aboard', p['aboardEnd'], '| finished', p['finish'] is not None)
        if '--notes' in sys.argv:
            for r in p['records']:
                if r['input'].get('type') == 'start':
                    continue
                print(f" {r['step']:02}/{r['gesture']:02} {str(r['hit'] or r['input']['type'])[:16]:16} act={str(r['action'])[:12]:12} cue={r['afterCue'][:30]:30} | {r['input'].get('note', '')[:170]}")
