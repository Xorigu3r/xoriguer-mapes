"""Genera www/zbe.json: zones de baixes emissions d'Espanya (OpenStreetMap, boundary=low_emission_zone) via Nominatim.
Ús: python -I eines/zbe.py   (1 petició per segon, com demana Nominatim)."""
import json, time, urllib.request, urllib.parse, pathlib
UA = {'User-Agent': 'XoriguerMapes/0.1 (eina zbe)'}
CERQUES = ['Zona de Baixes Emissions', 'Zona de Bajas Emisiones', 'ZBE', 'Emisio Gutxiko', 'low emission zone', 'Zona de Baixes Emisions']
zones = {}
for q in CERQUES:
    url = 'https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode({'q': q, 'countrycodes': 'es,ad', 'limit': 40, 'format': 'jsonv2', 'polygon_geojson': 1, 'polygon_threshold': 0.0003})
    for x in json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)):
        if x.get('type') != 'low_emission_zone' or x['osm_id'] in zones: continue
        g = x.get('geojson') or {}
        if g.get('type') == 'Polygon': anells = [g['coordinates'][0]]
        elif g.get('type') == 'MultiPolygon': anells = [p[0] for p in g['coordinates']]
        else: continue
        nom = x.get('name') or x['display_name'].split(',')[0]
        zones[x['osm_id']] = {'nom': nom, 'p': [[[round(a, 5), round(b, 5)] for a, b in r] for r in anells]}
    time.sleep(1.2)
out = pathlib.Path(__file__).resolve().parent.parent / 'www' / 'zbe.json'
out.write_text(json.dumps({'font': '© OpenStreetMap', 'data': time.strftime('%Y-%m-%d'), 'zones': list(zones.values())}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(len(zones), 'zones', out.stat().st_size, 'bytes')
for z in zones.values(): print(' ', z['nom'], sum(len(r) for r in z['p']))
