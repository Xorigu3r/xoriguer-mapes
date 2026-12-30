"""Genera www/provincies.json: caixa (w,s,e,n) de cada província a partir de les gasolineres del Ministeri.
Serveix per saber quines províncies cal baixar per buscar gasolineres al llarg de la ruta. Ús: python -I eines/provincies.py"""
import json, urllib.request, pathlib
URL = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/'
d = json.load(urllib.request.urlopen(urllib.request.Request(URL, headers={'Accept': 'application/json'}), timeout=180))
pts = {}
for e in d['ListaEESSPrecio']:
    try: lon, lat = float(e['Longitud (WGS84)'].replace(',', '.')), float(e['Latitud'].replace(',', '.'))
    except ValueError: continue
    pts.setdefault(e['IDProvincia'], []).append((lon, lat))
bb = {}
for k, l in pts.items():
    # fora les gasolineres mal situades (a més d'1,5° de la mitjana de la província)
    mx = sorted(x for x, _ in l)[len(l) // 2]; my = sorted(y for _, y in l)[len(l) // 2]
    l = [(x, y) for x, y in l if abs(x - mx) < 1.5 and abs(y - my) < 1.5]
    bb[k] = [min(x for x, _ in l) - 0.05, min(y for _, y in l) - 0.05, max(x for x, _ in l) + 0.05, max(y for _, y in l) + 0.05]
out = pathlib.Path(__file__).resolve().parent.parent / 'www' / 'provincies.json'
out.write_text(json.dumps({k: [round(x, 3) for x in v] for k, v in sorted(bb.items())}, separators=(',', ':')), encoding='utf-8')
print(len(bb), 'províncies')
