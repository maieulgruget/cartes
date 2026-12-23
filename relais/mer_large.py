#!/usr/bin/env python3
"""La mer au-delà des eaux françaises, pour le fond gris.

    python3 relais/mer_large.py        (écrit socle/mer-large.json ; demande shapely et mapbox-vector-tile)

Les tuiles vectorielles du Plan IGN dessinent la mer du monde entier jusqu'au zoom 6, puis seulement autour des côtes
françaises : au large de la Corse ou de La Réunion, la mer s'arrêtait net sur du blanc. Ici, la mer du zoom 6 moins celle du
zoom 7, sans les miettes le long des côtes ; le socle la peint sous l'autre, de la même teinte."""
import gzip, json, math, os, urllib.request
import mapbox_vector_tile as mvt
from shapely.geometry import MultiPolygon, Polygon, box, mapping
from shapely.ops import unary_union

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); U = 'https://data.geopf.fr/tms/1.0.0/PLAN.IGN/%d/%d/%d.pbf'
ZONES = [(-11.0, 39.0, 14.0, 52.5), (53.0, -23.5, 58.0, -19.0)]


def mer(z, o, s, e, n):
    N = 1 << z; X = lambda lo: int((lo + 180) / 360 * N); Y = lambda la: int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N); G = []
    for x in range(X(o), X(e) + 1):
        for y in range(Y(n), Y(s) + 1):
            try: b = urllib.request.urlopen(urllib.request.Request(U % (z, x, y), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}), timeout=60).read()
            except urllib.error.HTTPError: continue   # pas de tuile : pas de donnée
            c = mvt.decode(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b, default_options={'y_coord_down': True}).get('hydro_surf')
            if not c: continue
            pt = lambda p: ((x + p[0] / c['extent']) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + p[1] / c['extent']) / N)))))
            for f in c['features']:
                if f['properties'].get('symbo') != 'ZONE_MARINE': continue
                g = f['geometry']
                for p in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']): G.append(Polygon([pt(q) for q in p[0]], [[pt(q) for q in t] for t in p[1:]]).buffer(0))
    return unary_union(G) if G else Polygon()


if __name__ == '__main__':
    out = []
    for z in ZONES:
        tout = mer(6, *z).intersection(box(*z)); d = tout.difference(mer(7, *z).buffer(0.004)).buffer(-0.03).buffer(0.07).intersection(tout).simplify(0.004)   # déborde un peu sous la mer du zoom 7 : pas de fil blanc entre les deux
        for g in (d.geoms if isinstance(d, MultiPolygon) else [d]):
            if g.area > 0.01: out.append(g); print([round(v, 2) for v in g.bounds], round(g.area, 2))
    arr = lambda c: [round(c[0], 3), round(c[1], 3)] if isinstance(c[0], (int, float)) else [arr(x) for x in c]
    f = os.path.join(DEPOT, 'socle', 'mer-large.json'); m = mapping(MultiPolygon(out)); json.dump({'type': 'Feature', 'properties': {}, 'geometry': {'type': m['type'], 'coordinates': arr(m['coordinates'])}}, open(f, 'w'), separators=(',', ':')); print(os.path.getsize(f) // 1024, 'ko')
