"""Passos a nivell i ressalts d'Espanya i Andorra d'OpenStreetMap (Overpass) -> www/passos.json.

Format: { data, t: [passos a nivell], r: [ressalts] }, cada llista com la de semafors.json (1e-5 graus, diferències).
Ús: python -I eines/passos.py                 (baixa'ls)
    python -I eines/passos.py a.csv b.csv ... (dels CSV ja baixats: lat, lon, traffic_calming, railway)
"""
import datetime, json, sys, urllib.parse, urllib.request
from pathlib import Path

DESTI = Path(__file__).resolve().parent.parent / 'www' / 'passos.json'
RESSALT = '^(bump|hump|table|cushion)$'


def baixa(pais, que):
    q = (f'[out:csv(::lat,::lon,traffic_calming,railway;false)][timeout:90];area["ISO3166-1"="{pais}"][admin_level=2];'
         f'node[{que}](area);out;')
    r = urllib.request.Request('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode(),
                               {'User-Agent': 'XoriguerMapes/0.9 (dades)'})
    return urllib.request.urlopen(r, timeout=120).read().decode()


def comprimeix(pts):
    d, la, lo = [], 0, 0
    for a, b in sorted(pts, key=lambda p: (p[0] // 1000, p[1])):
        d += [a - la, b - lo]; la, lo = a, b
    return d


def main():
    textos = [Path(f).read_text(encoding='utf-8') for f in sys.argv[1:]] or \
        [baixa(p, q) for p in ('ES', 'AD') for q in ('railway=level_crossing', f'traffic_calming~"{RESSALT}"')]
    trens, ressalts = set(), set()
    for t in textos:
        for l in t.splitlines():
            c = l.split('\t') + ['', '', '']
            try: p = (round(float(c[0]) * 1e5), round(float(c[1]) * 1e5))
            except ValueError: continue
            if c[3] == 'level_crossing': trens.add(p)
            elif c[2] in ('bump', 'hump', 'table', 'cushion'): ressalts.add(p)
    if len(trens) < 3500 or len(ressalts) < 12000:
        sys.exit(f'Només {len(trens)} passos i {len(ressalts)} ressalts: la baixada ha fallat, no es toca res.')
    DESTI.write_text(json.dumps({'data': datetime.date.today().isoformat(), 't': comprimeix(trens), 'r': comprimeix(ressalts)},
                                separators=(',', ':')), encoding='utf-8')
    print(len(trens), 'passos a nivell,', len(ressalts), 'ressalts,', DESTI.stat().st_size >> 10, 'KB')


main()
