"""Puja les zones de comerços d'Overture (les fa llocs_overture.py) al bucket R2 xoriguer-baixades, a mapes/llocs/.
El Worker de XoriguerMirall les serveix a https://api.xoriguer.dev/api/mapes/llocs/<zona>.

Ús: python -I puja_llocs.py          (cal haver fet «npx wrangler login»)
L'índex es puja l'últim, perquè l'app no demani cap zona que encara no hi sigui.
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
DIR = Path(__file__).resolve().parent / 'llocs'


def puja(f):
    tipus = 'application/json' if f.suffix == '.json' else 'application/gzip'
    for _ in range(3):
        r = subprocess.run(['npx', '--yes', 'wrangler@4', 'r2', 'object', 'put', f'xoriguer-baixades/mapes/llocs/{f.name}',
                            '--file', str(f), '--remote', '--content-type', tipus],
                           shell=True, capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode == 0:
            return None
    return f.name + ': ' + (r.stdout + r.stderr)[-300:]


zones = sorted(DIR.glob('*.tsv.gz'))
print(len(zones), 'zones', flush=True)
with ThreadPoolExecutor(6) as ex:
    errors = [e for i, e in enumerate(ex.map(puja, zones)) if e or (i % 50 == 0 and print(i, flush=True))]
errors = [e for e in errors if e]
if errors:
    print('NO S\'HAN PUJAT:\n' + '\n'.join(errors))
    sys.exit(1)
e = puja(DIR / 'index.json')
print('index.json', 'ok' if not e else e)
sys.exit(1 if e else 0)
