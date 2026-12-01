# Scores recovered class names against the truth: R8/ProGuard's mapping.txt from a
# build of the same source (byte-identical to the app being studied).
# Input names: the JSON from match_classes.py ({obfuscated: {"match": name|null}}),
# or a Tiny v2 mapping. A guess counts as right if it names the original class,
# or (for R8-merged classes) any class mapped to the same obfuscated name.
# Usage: python3 -I score_mapping.py mapping.txt guesses.json|guesses.tiny [--show]
import sys, json, re
from collections import defaultdict
truth_file, guess_file = sys.argv[1], sys.argv[2]
show = '--show' in sys.argv
truth = defaultdict(set)   # obfuscated -> original names
for line in open(truth_file, encoding='utf-8'):
    m = re.match(r'^(\S+) -> (\S+):$', line)
    if m:
        truth[m.group(2)].add(m.group(1))
if guess_file.endswith('.json'):
    guesses = {k: v['match'] for k, v in json.load(open(guess_file)).items()}
else:
    guesses = {}
    for line in open(guess_file):
        p = line.rstrip('\n').split('\t')
        if p[0] == 'c': guesses[p[1].replace('/', '.')] = p[2].replace('/', '.')
renamed = {o for o, names in truth.items() if o not in names}
named = {o: g for o, g in guesses.items() if g}
right = {o for o, g in named.items() if g in truth.get(o, ())}
print(f'renamed classes (truth): {len(renamed)}; named: {len(named)}; right: {len(right)}; wrong: {len(named) - len(right)}')
print(f'precision: {len(right) / max(1, len(named)):.0%}; recall: {len(right) / max(1, len(renamed)):.0%}')
if show:
    for o, g in sorted(named.items()):
        print(('ok   ' if o in right else 'WRONG'), o, '->', g, '| truth:', ', '.join(sorted(truth.get(o, {'?'}))))
