#!/usr/bin/env python3
"""Plages d'une côte et leur horizon, pour le thème « Plage au soleil » (socle/plages.js).

    python3 relais/plages.py baie          (écrit baie/plages.json ; quelques minutes ; demande numpy, shapely, pyproj)

Pour savoir si une plage est au soleil à une heure donnée, il suffit de comparer la hauteur du soleil à celle de l'horizon
dans sa direction. L'horizon, lui, ne change pas : il est relevé ici une fois pour toutes, et la page n'a plus qu'à lire.

 1. Les plages : les « Plage » nommées de la BD TOPO (detail_orographique), chacune avec le sable et les galets qui l'entourent
    (zone_d_estran), jusqu'à mi-chemin de la plage voisine, à RAYON m au plus (500 à 1 300, selon l'importance du nom), sur LARGEUR m sous
    la laisse des plus hautes eaux. Au-dessus de 8,5 m, c'est le pied de la falaise ou la dune, pas la plage : écarté.
 2. Quarante-huit points par plage : le sable est rangé du plus haut au plus bas, coupé en douze bandes de même surface, et
    quatre points sont pris dans chaque bande, répartis d'un bout à l'autre de la plage.
 3. En chaque point, la hauteur de l'horizon tous les 3 degrés, de l'azimut 50 à 311 (le soleil n'en sort pas sous cette
    latitude) : modèle de surface LiDAR HD à 2 m jusqu'à 400 m, à 8 m jusqu'à 3 km (falaise, arbres et maisons compris),
    puis modèle de terrain à 40 m jusqu'à 15 km. L'œil est à 30 cm du sable : quelqu'un d'allongé.
Limites : les arbres sont ceux du jour du relevé, feuillage plein ou non, et comptés opaques ; un parasol, un camping-car ou
une maison plus récente que le relevé n'y sont pas."""
import json, math, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from pyproj import Transformer
from shapely.geometry import MultiPoint, Point, mapping, shape
from shapely.ops import unary_union, voronoi_diagram
from shapely.strtree import STRtree
from shapely import contains_xy

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZONES = {'baie': (-3.06, 48.47, -2.22, 48.90)}
RAYON, LARGEUR, PLUS_HAUT = {1: 1300, 2: 1300, 3: 900}, 220, 8.5   # rayon selon l'importance du nom ; 500 m pour les petites
BANDES, PAR_BANDE = 12, 4
AZ0, PAS_AZ, NB_AZ = 50, 3, 88
OEIL = 0.3
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}
WFS = 'https://data.geopf.fr/wfs/ows'
MNS = 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G'
MNT = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G'
ALTI = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES'
VERS_GEO = Transformer.from_crs(2154, 4326, always_xy=True).transform
VERS_L93 = Transformer.from_crs(4326, 2154, always_xy=True).transform


def lire(u, essais=5):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r: return r.read()
        except Exception:
            if k == essais - 1: raise
            time.sleep(2 + 3 * k)


def wfs(couche, filtre, n=1000):
    out = []
    while True:
        q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES=couche, OUTPUTFORMAT='application/json', SRSNAME='EPSG:2154', COUNT=n, STARTINDEX=len(out), CQL_FILTER=filtre)
        j = json.loads(lire(WFS + '?' + urllib.parse.urlencode(q))); out += j['features']
        if len(j['features']) < n: return out


def altitudes(couche, x0, y0, x1, y1, pas):
    """Grille d'altitudes en Lambert 93, ligne 0 au nord ; les absences valent -inf (rien n'y arrête le soleil)."""
    w, h = max(2, round((x1 - x0) / pas)), max(2, round((y1 - y0) / pas))
    u = f'https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={couche}&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:2154&BBOX={x0},{y0},{x1},{y1}&WIDTH={w}&HEIGHT={h}'
    a = np.frombuffer(lire(u), '<f4', w * h).reshape(h, w).copy(); a[~((a > -500) & (a < 9000))] = -np.inf
    return dict(z=a, x0=x0, y1=y1, pas=pas, w=w, h=h)


def lisible(g, x, y):
    i = np.floor((x - g['x0']) / g['pas']).astype(int); j = np.floor((g['y1'] - y) / g['pas']).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < g['w']) & (j < g['h']); r = np.full(x.shape, -np.inf, np.float32); r[ok] = g['z'][j[ok], i[ok]]; return r


# Une hauteur d'horizon par caractère, plus fine au ras de l'horizon, là où le soleil passe lentement : 0 à 90 pour 0 à 75 degrés.
ALPHABET = [chr(c) for c in range(35, 127) if c != 92]
def coder(h): return ''.join(ALPHABET[min(90, max(0, round((max(0, v) / 75) ** (1 / 1.5) * 90)))] for v in h)


def main(zone):
    o, s, e, n = ZONES[zone]; boite = f'BBOX(geometrie,{s},{o},{n},{e})'
    noms = [f for f in wfs('BDTOPO_V3:detail_orographique', f"nature='Plage' AND {boite}") if f['properties']['toponyme']]
    sable = unary_union([shape(f['geometry']).buffer(0) for f in wfs('BDTOPO_V3:zone_d_estran', boite) if f['properties']['nature'] != 'Rocher'])
    laisse = unary_union([shape(f['geometry']) for f in wfs('BDTOPO_V3:limite_terre_mer', boite) if f['properties']['niveau'] == 'Plus hautes eaux'])
    communes = [(shape(f['geometry']).buffer(0), f['properties']['nom_officiel']) for f in wfs('BDTOPO_V3:commune', boite)]
    centres = [Point(f['geometry']['coordinates'][:2]) for f in noms]
    cellules = list(voronoi_diagram(MultiPoint(centres), envelope=MultiPoint(centres).buffer(5000)).geoms); arbre = STRtree(cellules)
    haut = sable.intersection(laisse.buffer(LARGEUR)); print(len(noms), 'plages nommées', flush=True)
    def une(fc):
        f, c = fc
        p = f['properties']; nom = p['toponyme'][0].upper() + p['toponyme'][1:]
        cellule = next(cellules[k] for k in arbre.query(c) if cellules[k].covers(c))
        zone_ = haut.intersection(cellule).intersection(c.buffer(RAYON.get(int(p['importance']), 500)))
        if zone_.is_empty: print('  sans sable :', nom); return None
        # La plage d'un seul tenant (à 20 m près : un ruisseau, une cale) qui porte le nom.
        morceaux = [zone_.intersection(m) for m in getattr(zone_.buffer(10), 'geoms', [zone_.buffer(10)])]
        plage = min(morceaux, key=lambda m: m.distance(c) - (1e-4 * m.area if m.distance(c) < 60 else 0))
        if plage.distance(c) > 150 or plage.area < 1500: print('  écartée :', nom, round(plage.distance(c)), 'm,', round(plage.area), 'm²'); return None
        x0, y0, x1, y1 = plage.bounds
        pas = max(5, math.sqrt(plage.area / 6000)); X, Y = np.meshgrid(np.arange(x0 + pas / 2, x1, pas), np.arange(y0 + pas / 2, y1, pas))
        X, Y = X.ravel(), Y.ravel(); d = contains_xy(plage, X, Y); X, Y = X[d], Y[d]
        sol = altitudes(MNT, x0 - 10, y0 - 10, x1 + 10, y1 + 10, 2); Z = lisible(sol, X, Y); d = (Z > -20) & (Z < PLUS_HAUT)
        if d.sum() < 60:   # hors du LiDAR HD : le relief courant de l'IGN
            sol = altitudes(ALTI, x0 - 10, y0 - 10, x1 + 10, y1 + 10, 2); Z = lisible(sol, X, Y); d = (Z > -20) & (Z < PLUS_HAUT)
        if d.sum() < 60: print('  sans relief :', nom, int(d.sum())); return None
        X, Y, Z = X[d], Y[d], Z[d]
        # Le long de la plage : la plus grande direction du nuage de points.
        A = np.c_[X - X.mean(), Y - Y.mean()]; long = A @ np.linalg.svd(A, full_matrices=False)[2][0]
        choix = []
        for b in np.array_split(np.argsort(-Z), BANDES):
            b = b[np.argsort(long[b])]; choix += [b[int((k + .5) / PAR_BANDE * len(b))] for k in range(PAR_BANDE)]
        x, y, z = X[choix], Y[choix], Z[choix]
        horizon = np.zeros((len(x), NB_AZ)); az = np.radians(AZ0 + PAS_AZ * np.arange(NB_AZ))
        for couche, d0, d1, r in ((MNS, 4, 400, 2), (MNS, 400, 3000, 8), (MNT, 3000, 15000, 40)):
            g = altitudes(couche, x0 - d1, y0 - d1, x1 + d1, y1 + d1, r); dist = np.arange(d0, d1, r)
            for k, a in enumerate(az):
                v = lisible(g, x[:, None] + math.sin(a) * dist, y[:, None] + math.cos(a) * dist) - (z[:, None] + OEIL) - dist ** 2 / 14.6e6   # courbure de la Terre, réfraction comprise
                horizon[:, k] = np.maximum(horizon[:, k], np.degrees(np.arctan2(v, dist)).max(1))
        geo = lambda q: [round(v, 5) for v in VERS_GEO(q[0], q[1])]
        forme = plage.buffer(4).simplify(4).buffer(0); polys = [q for q in getattr(forme, 'geoms', [forme]) if q.area > 200]
        ou = min(communes, key=lambda q: q[0].distance(c)); ctr = plage.intersection(c.buffer(25)); ctr = c if not ctr.is_empty else plage.representative_point()
        r = dict(n=nom, c=ou[1], i=int(p['importance']), p=geo((ctr.x, ctr.y)), b=geo((x0, y0)) + geo((x1, y1)), s=round(plage.area), z=[round(float(v), 1) for v in z],
                           h=''.join(coder(l) for l in horizon), g=[[[geo(q) for q in r.coords] for r in [q.exterior] + [t for t in q.interiors if t.length > 60]] for q in polys])
        print(f'  {nom} ({ou[1]}) : {plage.area / 1e4:.1f} ha, de {z.max():.1f} à {z.min():.1f} m, horizon au plus haut {horizon.max():.0f}°', flush=True)
        return r
    with ThreadPoolExecutor(4) as ex: sortie = [r for r in ex.map(une, zip(noms, centres)) if r]
    sortie.sort(key=lambda q: (q['i'], q['n']))
    t = json.dumps(dict(source='BD TOPO et LiDAR HD, IGN', fait=time.strftime('%Y-%m-%d'), bandes=BANDES, parBande=PAR_BANDE, azimut=[AZ0, PAS_AZ, NB_AZ], plages=sortie), ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(DEPOT, zone, 'plages.json'), 'w', encoding='utf-8').write(t); print(len(sortie), 'plages,', len(t) // 1024, 'ko')


if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else 'baie')
