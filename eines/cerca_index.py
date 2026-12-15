"""Índex de cerca sense connexió de Xoriguer Mapes: pobles, carrers i llocs amb nom d'un .osm.pbf.

Ús: python cerca_index.py zona.osm.pbf sortida.cerca.tsv

Cada línia (UTF-8, separada per tabuladors): clau, nom, lloc, lon, lat, tipus, pes
  - clau: nom + lloc en minúscules, sense accents ni signes (és el que compara RutesPlugin.cerca)
  - lloc: el poble o la ciutat més propera (per als carrers i els llocs)
  - pes: importància (ciutat 5 … llocs 1); els carrers amb el mateix nom al mateix poble surten una sola vegada.
"""
import math
import re
import sys
import unicodedata

import osmium

PLACES = {'city': 5.0, 'town': 4.0, 'village': 3.0, 'suburb': 2.5, 'quarter': 2.0, 'hamlet': 2.0, 'neighbourhood': 1.5,
          'isolated_dwelling': 1.0, 'locality': 0.8}
POBLE = {'city', 'town', 'village', 'hamlet'}
CARRERS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
           'pedestrian', 'service', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
POI = ('amenity', 'tourism', 'shop', 'leisure', 'historic', 'office', 'railway', 'aeroway', 'healthcare', 'natural', 'sport', 'craft')
POI_PES = {'aerodrome': 3.0, 'station': 2.5, 'hospital': 2.5, 'university': 2.2, 'museum': 2.2, 'stadium': 2.0, 'peak': 1.8,
           'attraction': 1.8, 'castle': 1.8, 'monastery': 1.8, 'fuel': 1.5, 'parking': 1.2, 'hotel': 1.5, 'school': 1.4}


def clau(s):
    n = unicodedata.normalize('NFD', (s or '').lower())
    n = ''.join(ch for ch in n if unicodedata.category(ch) != 'Mn')
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9ñç ]', ' ', n)).strip()


class Lector(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.places, self.carrers, self.pois = [], {}, []

    def node(self, n):
        t = n.tags
        nom = t.get('name')
        if not nom:
            return
        p = t.get('place')
        if p in PLACES:
            self.places.append((nom, n.location.lon, n.location.lat, p, PLACES[p]))
            return
        for k in POI:
            v = t.get(k)
            if v:
                self.pois.append((nom, n.location.lon, n.location.lat, v, POI_PES.get(v, 1.0)))
                return

    def way(self, w):
        t = w.tags
        nom = t.get('name')
        if not nom:
            return
        hw = t.get('highway')
        try:
            nodes = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except osmium.InvalidLocationError:
            return
        if not nodes:
            return
        lon, lat = nodes[len(nodes) // 2]
        if hw in CARRERS:
            self.carrers.setdefault(nom, []).append((lon, lat))
            return
        for k in POI:
            v = t.get(k)
            if v:
                self.pois.append((nom, lon, lat, v, POI_PES.get(v, 1.0)))
                return


def main(pbfs, sortida):
    h = Lector()
    for pbf in pbfs:   # p. ex. Espanya i Andorra
        h.apply_file(pbf, locations=True, idx='flex_mem')
    # Pobles en una graella de 0,1° per trobar el més proper
    graella = {}
    for nom, lon, lat, p, _ in h.places:
        if p in POBLE:
            graella.setdefault((int(lon * 10), int(lat * 10)), []).append((nom, lon, lat, PLACES[p]))

    def proper(lon, lat):
        gx, gy = int(lon * 10), int(lat * 10)
        millor, md = '', 1e9
        for r in (1, 2, 3):
            for x in range(gx - r, gx + r + 1):
                for y in range(gy - r, gy + r + 1):
                    for nom, plon, plat, pes in graella.get((x, y), ()):
                        d = math.hypot((plon - lon) * math.cos(math.radians(lat)), plat - lat) / (1 + 0.15 * pes)
                        if d < md:
                            millor, md = nom, d
            if millor:
                return millor
        return ''

    files = []
    for nom, lon, lat, p, pes in h.places:
        files.append((nom, proper(lon, lat) if p not in POBLE else '', lon, lat, 'lloc', pes))
    for nom, punts in h.carrers.items():
        vistos = {}
        for lon, lat in punts:
            poble = proper(lon, lat)
            vistos.setdefault(poble, (lon, lat))
        for poble, (lon, lat) in vistos.items():
            files.append((nom, poble, lon, lat, 'carrer', 1.3))
    for nom, lon, lat, v, pes in h.pois:
        files.append((nom, proper(lon, lat), lon, lat, v, pes))
    with open(sortida, 'w', encoding='utf-8', newline='\n') as f:
        for nom, lloc, lon, lat, tipus, pes in files:
            nom, lloc = nom.replace('\t', ' '), lloc.replace('\t', ' ')
            if lloc == nom:
                lloc = ''
            f.write(f'{clau(nom + " " + lloc)}\t{nom}\t{lloc}\t{lon:.6f}\t{lat:.6f}\t{tipus}\t{pes:.1f}\n')
    print(f'{len(files)} entrades: {len(h.places)} llocs, {sum(len(v) for v in h.carrers.values())} trams de carrer, {len(h.pois)} punts')


if __name__ == '__main__':
    # cerca_index.py <entrada.osm.pbf> [<entrada2.osm.pbf> ...] <sortida.tsv>
    main(sys.argv[1:-1], sys.argv[-1])
