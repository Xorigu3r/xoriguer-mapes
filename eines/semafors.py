"""Semàfors d'Espanya i Andorra d'OpenStreetMap (Overpass) -> www/semafors.json.

El servei de rutes (Valhalla) es deixa els que són a mig carrer (passos de vianants, entrades de rotonda): l'app posa els
que cauen just a sobre de la ruta (NAV.semaforsRuta). Format: { data, d: [lat, lon, lat, lon...] }, en 1e-5 graus i
diferències amb l'anterior.
Ús: python -I eines/semafors.py            (baixa'ls)
    python -I eines/semafors.py ES.csv AD.csv   (dels CSV ja baixats)
"""
import datetime, json, sys, urllib.parse, urllib.request
from pathlib import Path

DESTI = Path(__file__).resolve().parent.parent / 'www' / 'semafors.json'

# Els que falten a OpenStreetMap (lat, lon), a sobre del carrer. Si algun dia hi són, es poden treure d'aquí.
EXTRA = [
    (41.25390, 1.24858),   # Vallmoll, N-240: pas de vianants uns 300 m abans del radar (25/12/2026, ho va dir l'usuari; vist a l'ortofoto)
    (41.25379, 1.24868),   # el mateix, a l'altre sentit (traçat a part)
    (41.36240, 1.29324),   # el Pla de Santa Maria, av. de Gaudí amb el supermercat (28/12/2026, ho va dir l'usuari; línies de parada a l'ortofoto)
]


def baixa(pais):
    q = f'[out:csv(::lat,::lon;false)][timeout:90];area["ISO3166-1"="{pais}"][admin_level=2];node[highway=traffic_signals](area);out;'
    r = urllib.request.Request('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode(),
                               {'User-Agent': 'XoriguerMapes/0.8 (dades)'})
    return urllib.request.urlopen(r, timeout=120).read().decode()


def main():
    textos = [Path(f).read_text(encoding='utf-8') for f in sys.argv[1:]] or [baixa(p) for p in ('ES', 'AD')]
    pts = set()
    for t in textos:
        for l in t.splitlines():
            c = l.split('\t')
            try: pts.add((round(float(c[0]) * 1e5), round(float(c[1]) * 1e5)))
            except (ValueError, IndexError): pass
    n = len(pts)
    if n < 40000: sys.exit(f'Només {n} semàfors: la baixada ha fallat, no es toca res.')
    pts |= {(round(a * 1e5), round(b * 1e5)) for a, b in EXTRA}
    d, la, lo = [], 0, 0
    for a, b in sorted(pts, key=lambda p: (p[0] // 1000, p[1])):
        d += [a - la, b - lo]; la, lo = a, b
    DESTI.write_text(json.dumps({'data': datetime.date.today().isoformat(), 'd': d}, separators=(',', ':')), encoding='utf-8')
    print(len(pts), 'semàfors,', DESTI.stat().st_size >> 10, 'KB')


main()
