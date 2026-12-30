"""Comerços i llocs d'Overture Maps (Places) per a la cerca de Xoriguer Mapes.

OpenStreetMap no té molts comerços petits (a Valls, «Comercial Verdun»). Overture els té: publica cada mes uns 60 milions
de llocs amb llicència oberta (CDLA-Permissive-2.0). Aquesta eina en treu els d'Espanya i Andorra i els parteix en zones:
de 1° al camp, i més petites on n'hi ha molts (fins a 1/32° al centre de Madrid o Barcelona), perquè cap fitxer sigui gros.

Ús (amb duckdb):
    python llocs_overture.py [versió]          p. ex. 2026-11-18.0 (si no, la darrera)

Deixa a eines/llocs/:
    index.json                 {"versio", "zones": ["z_x_y", ...]}  (z = divisions per grau: 1, 2, 4… 32)
    <z_x_y>.tsv.gz             una línia per lloc: nom, adreça, poble, categoria, lon, lat, telèfon, web
                               (les dues darreres, des del 18/12/2026, per a la fitxa del lloc; les apps velles no les llegeixen)
Les puja puja_llocs.py al bucket R2 xoriguer-baixades (mapes/llocs/) i el Worker les serveix a /api/mapes/llocs/<zona>.
"""
import gzip
import json
import math
import re
import sys
import urllib.request
from pathlib import Path

import duckdb

SORT = Path(__file__).resolve().parent / 'llocs'
MAX = 15000          # llocs per fitxer abans de partir la zona en 4
Z_MAX = 32           # 1/32 de grau com a molt (uns 3 km)
MIN_CONF = 0.45      # Overture marca 0,5 molts comerços reals que només surten en una font


def darrera_versio():
    xml = urllib.request.urlopen('https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/', timeout=30).read().decode()
    return sorted(re.findall(r'<Prefix>release/([^<]+)/</Prefix>', xml))[-1]


def neteja(s):
    return re.sub(r'[\t\r\n]+', ' ', s or '').strip()


def main():
    versio = sys.argv[1] if len(sys.argv) > 1 else darrera_versio()
    SORT.mkdir(exist_ok=True)
    for f in SORT.glob('*.tsv.gz'):
        f.unlink()
    c = duckdb.connect()
    c.sql("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    print('Overture', versio, '…')
    files = c.sql(f"""
        SELECT names.primary, addresses[1].freeform, addresses[1].locality, basic_category,
               round((bbox.xmin + bbox.xmax) / 2, 5), round((bbox.ymin + bbox.ymax) / 2, 5), phones[1], websites[1]
        FROM read_parquet('s3://overturemaps-us-west-2/release/{versio}/theme=places/type=place/*', hive_partitioning=1)
        WHERE ((bbox.xmin BETWEEN -9.6 AND 4.5 AND bbox.ymin BETWEEN 35.8 AND 43.95)
               OR (bbox.xmin BETWEEN -18.3 AND -13.3 AND bbox.ymin BETWEEN 27.5 AND 29.5))
          AND addresses[1].country IN ('ES', 'AD') AND names.primary IS NOT NULL
          AND coalesce(operating_status, 'open') = 'open' AND confidence >= {MIN_CONF}
    """).fetchall()
    print(len(files), 'llocs')

    def parteix(llocs, z, x, y):
        if len(llocs) <= MAX or z >= Z_MAX:
            return [((z, x, y), llocs)]
        sub = {}
        for l in llocs:
            sx, sy = math.floor(l[4] * z * 2), math.floor(l[5] * z * 2)
            sub.setdefault((sx, sy), []).append(l)
        out = []
        for (sx, sy), ll in sub.items():
            out += parteix(ll, z * 2, sx, sy)
        return out

    arrel = {}
    for l in files:
        arrel.setdefault((math.floor(l[4]), math.floor(l[5])), []).append(l)
    zones, total = [], 0
    for (x, y), ll in arrel.items():
        for (z, zx, zy), part in parteix(ll, 1, x, y):
            clau = f'{z}_{zx}_{zy}'
            text = ''.join('\t'.join([neteja(a), neteja(b), neteja(cc), neteja(d), f'{e:.5f}', f'{f:.5f}', neteja(t), neteja(w)]).rstrip('\t') + '\n'
                           for a, b, cc, d, e, f, t, w in part)
            (SORT / f'{clau}.tsv.gz').write_bytes(gzip.compress(text.encode('utf-8'), 9))
            zones.append(clau)
            total += (SORT / f'{clau}.tsv.gz').stat().st_size
    (SORT / 'index.json').write_text(json.dumps({'versio': versio, 'zones': sorted(zones)}, separators=(',', ':')), encoding='utf-8')
    mida = max((SORT / f'{z}.tsv.gz').stat().st_size for z in zones)
    print(f'{len(zones)} zones, {total / 1e6:.0f} MB en total, la més gran {mida / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
