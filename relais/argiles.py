#!/usr/bin/env python3
"""Données d'argiles/ : l'argile des Alpes-Maritimes, son exposition au retrait-gonflement (cartes de 2020 et de 2026) et l'humidité du sol mois par mois depuis août 1958.

   python3 -B relais/argiles.py prendre DOSSIER     télécharge (data.gouv.fr, Géorisques, Météo-France, Géoplateforme) : environ 550 Mo
   python3 -B relais/argiles.py faire DOSSIER       écrit argiles/donnees/

Demande numpy, pillow, shapely, rasterio, pyproj, pmtiles et mapbox-vector-tile. Sources, méthode et limites : argiles/LISEZMOI.md."""
import glob, gzip, json, math, os, sys, time, urllib.parse, urllib.request, warnings
from concurrent.futures import ThreadPoolExecutor
import numpy as np
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'argiles', 'donnees')
R = 6378137 * math.pi; PAS = 40.; X0, Y0, X1, Y1 = 736000, 5378000, 862000, 5526000; L, H = int((X1 - X0) / PAS), int((Y1 - Y0) / PAS)      # Web Mercator ; 40 unités = 29 m sur le terrain
GP = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:3857'
CARTES = {'v2020': 'https://static.data.gouv.fr/resources/carte-des-risques-retrait-gonflement-des-argiles/20251113-144847/argile.pmtiles', 'v2026': 'https://static.data.gouv.fr/resources/carte-des-risques-retrait-gonflement-des-argiles-2026/20260401-081931/argile-2026.pmtiles'}

PUBLIC = {'Enseignement primaire': 'e', 'Collège': 'e', 'Lycée': 'e', 'Mairie': 'm', 'Hôpital': 's', 'Etablissement hospitalier': 's', 'Maison de retraite': 's', "Structure d''accueil pour personnes handicapées": 's', 'Caserne de pompiers': 'u', 'Gendarmerie': 'u', 'Police': 'u'}      # e école, m mairie, s santé et accueil, u secours et police

def lire(u, essais=5):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'cartes-perso'}), timeout=300) as r: return r.read()
        except Exception as e:
            if k == essais - 1: raise
            time.sleep(3 + 4 * k)


def prendre(D):
    os.makedirs(D + '/sim', exist_ok=True); garder = lambda f, u: os.path.exists(D + '/' + f) or open(D + '/' + f, 'wb').write(lire(u))
    for n, u in CARTES.items(): garder(n + '.pmtiles', u)
    for r in json.loads(lire('https://www.data.gouv.fr/api/1/datasets/donnees-changement-climatique-sim-mensuelle/'))['resources']:
        if 'MENS_SIM2' in r['url']: garder('sim/' + r['url'].split('/')[-1], r['url'])
    garder('communes.json', GP + '&TYPENAMES=ADMINEXPRESS-COG-CARTO.LATEST:commune&COUNT=500&CQL_FILTER=' + urllib.parse.quote("code_insee_du_departement='06'"))
    def arretes(c):
        Q, p = [], 1
        while True:
            d = json.loads(lire(f'https://www.georisques.gouv.fr/api/v1/gaspar/catnat?code_insee={c}&page={p}&page_size=50')); Q += d['data']; p += 1
            if p > d['total_pages']: assert len(Q) == d['results']; return c, Q
    with ThreadPoolExecutor(4) as x: json.dump(dict(x.map(arretes, [f['properties']['code_insee'] for f in json.load(open(D + '/communes.json'))['features']])), open(D + '/catnat.json', 'w'))
    def dalle(b):      # maisons individuelles : bâtiment résidentiel d'un seul logement (BD TOPO)
        S, i = {}, 0
        while True:
            d = json.loads(lire(GP + '&TYPENAMES=BDTOPO_V3:batiment&PROPERTYNAME=cleabs,geometrie&COUNT=5000&SORTBY=cleabs&STARTINDEX=%d&CQL_FILTER=' % i + urllib.parse.quote("usage_1='Résidentiel' AND nombre_de_logements=1 AND BBOX(geometrie,%d,%d,%d,%d,'EPSG:3857')" % b)))
            for f in d['features']: a = np.array(f['geometry']['coordinates'][0][0])[:-1, :2]; S[f['properties']['cleabs']] = a.mean(0)
            i += 5000
            if i >= d['numberMatched']: return S
    M = {}
    with ThreadPoolExecutor(4) as x:
        for s in x.map(dalle, [(x, y, x + 14000, y + 14000) for x in range(X0, X1, 14000) for y in range(Y0, Y1, 14000)]): M.update(s)
    np.save(D + '/maisons.npy', np.array(list(M.values()))); a = np.zeros((H, L), 'f4'); n = 1575
    for j in range(0, H, n):
        for i in range(0, L, n): w, h = min(n, L - i), min(n, H - j); a[j:j + h, i:i + w] = np.frombuffer(lire('https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&CRS=EPSG:3857&BBOX=%f,%f,%f,%f&WIDTH=%d&HEIGHT=%d&FORMAT=image/x-bil;bits=32' % (X0 + i * PAS, Y1 - (j + h) * PAS, X0 + (i + w) * PAS, Y1 - j * PAS, w, h)), '<f4').reshape(h, w)
    np.save(D + '/altitude.npy', a)
    zone = "BBOX(geometrie,%d,%d,%d,%d,'EPSG:3857')" % (X0, Y0, X1, Y1)
    def tout(couche, champs, filtre):
        F, i = [], 0
        while True:
            d = json.loads(lire(GP + f'&TYPENAMES=BDTOPO_V3:{couche}&PROPERTYNAME={champs},geometrie&COUNT=5000&SORTBY=cleabs&STARTINDEX={i}&CQL_FILTER=' + urllib.parse.quote(filtre))); F += d['features']; i += 5000
            if i >= d['numberMatched']: return F
    json.dump([[f['properties']['toponyme'], f['properties']['importance'], *np.array(shape_centre(f['geometry'])).round().tolist()] for f in tout('zone_d_habitation', 'cleabs,toponyme,importance', zone + " AND toponyme IS NOT NULL")], open(D + '/lieux.json', 'w'))
    # bâtiments qui reçoivent du public, et longueur de toutes les routes et rues revêtues
    json.dump([[f['properties']['nature'], f['properties']['toponyme'], *np.array(shape_centre(f['geometry'])).round().tolist()] for f in tout('zone_d_activite_ou_d_interet', 'cleabs,nature,toponyme', zone + " AND nature IN (%s)" % ','.join("'%s'" % q for q in PUBLIC))], open(D + '/publics.json', 'w'))
    json.dump([[bool(f['properties'].get('prive')), [[round(p[0]), round(p[1])] for p in f['geometry']['coordinates']]] for f in tout('troncon_de_route', 'cleabs,nature,prive', zone + " AND nature IN ('Route à 1 chaussée','Route à 2 chaussées','Rond-point','Bretelle','Type autoroutier')")], open(D + '/voirie.json', 'w'))
    json.dump([[int(f['properties']['importance']), [[round(p[0]), round(p[1])] for p in f['geometry']['coordinates']]] for f in tout('troncon_de_route', 'cleabs,importance', zone + " AND importance IN ('1','2','3','4')")], open(D + '/routes.json', 'w'))


def shape_centre(g):
    from shapely.geometry import shape; p = shape(g).representative_point(); return p.x, p.y


def tuiles(f):
    """Les zones d'un fichier PMTiles, en Web Mercator, au dernier niveau de détail."""
    import mapbox_vector_tile, shapely; from pmtiles.reader import Reader, MmapSource; from shapely.geometry import shape
    r = Reader(MmapSource(open(f, 'rb'))); n = 2 * R / 4096; S = []
    for x in range(int((X0 + R) // n), int((X1 + R) // n) + 1):
        for y in range(int((R - Y1) // n), int((R - Y0) // n) + 1):
            t = r.get(12, x, y)
            if not t: continue
            d = mapbox_vector_tile.decode(gzip.decompress(t) if t[:2] == b'\x1f\x8b' else t, default_options={'y_coord_down': True})['rga']; k = n / d['extent']
            for q in d['features']: S.append((shapely.transform(shape(q['geometry']), lambda p: np.stack([x * n - R + p[:, 0] * k, R - y * n - p[:, 1] * k], 1)), {'Faible': 1, 'Moyen': 2, 'Fort': 3}[q['properties']['ALEA']]))
    return sorted(S, key=lambda s: s[1])


def faire(D):
    warnings.filterwarnings('ignore'); import shapely; from PIL import Image; from pyproj import Transformer; from rasterio.features import rasterize; from rasterio.transform import from_origin; from shapely.geometry import shape, mapping
    os.makedirs(ICI, exist_ok=True); T = from_origin(X0, Y1, PAS, PAS); dessin = lambda S: rasterize(S, (H, L), transform=T, fill=0, dtype='uint8'); C = json.load(open(D + '/communes.json'))['features']; com = dessin([(f['geometry'], i + 1) for i, f in enumerate(C)]); V = {n: dessin(tuiles(f'{D}/{n}.pmtiles')) * (com > 0) for n in CARTES}
    Image.fromarray(((V['v2020'] + 4 * V['v2026'] + 16 * (com > 0)) * 8).astype('u1')).save(ICI + '/niveaux.png', optimize=True)
    lat = 2 * np.arctan(np.exp((Y1 - (np.arange(H) + .5) * PAS) / 6378137)) - np.pi / 2; k = np.cos(lat)[:, None]; km2 = np.broadcast_to((PAS * k) ** 2 / 1e6, (H, L)); surf = {n: [round(float(km2[(V[n] == q) & (com > 0)].sum()), 1) for q in range(4)] for n in V}
    # relief : lumière du nord-ouest, estompée, sans toucher à la mer
    z = np.load(D + '/altitude.npy'); z = np.where(np.isfinite(z) & (z > -50), np.maximum(z, 0), 0); f = np.exp(-np.arange(-4, 5) ** 2 / 2.4); f /= f.sum(); z = np.apply_along_axis(np.convolve, 1, np.apply_along_axis(np.convolve, 0, z, f, 'same'), f, 'same'); gy, gx = np.gradient(z, PAS); gx, gy = gx / k * 1.7, -gy / k * 1.7; o = np.zeros_like(z); s = np.sqrt(1 + gx ** 2 + gy ** 2)
    for az, p in ((315, .5), (270, .25), (0, .25)): a = math.radians(az); o += p * (math.sin(math.radians(45)) + math.cos(math.radians(45)) * (-gx * math.sin(a) - gy * math.cos(a))) / s
    Image.fromarray(np.clip(o * 180, 0, 255).astype('u1')).resize((2100, round(2100 * H / L)), Image.LANCZOS).save(ICI + '/relief.webp', quality=62, method=6)
    # humidité : modèle SIM de Météo-France, mailles de 8 km en Lambert II étendu
    t = Transformer.from_crs(3857, 27572, always_xy=True).transform; b = np.array([t(x, y) for x in (X0, X1) for y in (Y0, Y1)]) / 8000; ox, oy = np.floor(b.min(0)) - 1; nx, ny = (np.ceil(b.max(0)) - (ox, oy) + 2).astype(int); W = {}
    for f in sorted(glob.glob(D + '/sim/*.gz')):
        with gzip.open(f, 'rt') as g:
            e = g.readline().strip().split(';'); i, j, m, w = (e.index(q) for q in ('LAMBX', 'LAMBY', 'DATE', 'SWI'))
            for l in g:
                p = l.split(';'); u, v = float(p[i]) / 80 - ox, float(p[j]) / 80 - oy
                if 0 <= u < nx and 0 <= v < ny: W.setdefault(int(p[m]), np.full((ny, nx), np.nan))[round(v), round(u)] = float(p[w])
    mois = sorted(W); assert len(mois) == (mois[-1] // 100 - mois[0] // 100) * 12 + mois[-1] % 100 - mois[0] % 100 + 1; A = np.array([W[q] for q in mois]); vide = np.isnan(A[0]); assert (np.isnan(A) == vide).all()
    J, I = np.nonzero(~vide); jj, ii = np.nonzero(vide); pr = ((jj[:, None] - J) ** 2 + (ii[:, None] - I) ** 2).argmin(1); A[:, jj, ii] = A[:, J[pr], I[pr]]      # mer et étranger : la maille la plus proche
    open(ICI + '/eau.bin', 'wb').write(np.clip(np.rint(A * 200), 0, 255).astype('u1').tobytes()); px = np.random.default_rng(1).uniform((X0, Y0), (X1, Y1), (4000, 2)); q = np.array(t(px[:, 0], px[:, 1])).T / 8000 - (ox, oy); base = np.c_[np.ones(4000), (px - (X0, Y0)) / 1e5]; aff, *_ = np.linalg.lstsq(base, q, rcond=None); print('écart du passage en mailles :', round(float(np.abs(base @ aff - q).max() * 8), 2), 'km')
    yy, xx = np.nonzero(V['v2026'] >= 2); c = np.random.default_rng(1).choice(len(yy), 80000, replace=False); g = np.c_[np.ones(80000), (xx[c] + .5) * PAS / 1e5, (Y1 - Y0 - (yy[c] + .5) * PAS) / 1e5] @ aff; poids = np.zeros((ny, nx)); np.add.at(poids, (np.rint(g[:, 1]).astype(int), np.rint(g[:, 0]).astype(int)), 1); moy = (A * poids / poids.sum()).sum((1, 2))
    # quartiers et routes, pour se repérer dans une commune
    dedans = lambda x, y: X0 < x < X1 and Y0 < y < Y1 and com[int((Y1 - y) / PAS), int((x - X0) / PAS)] > 0; lieux = sorted([int(i), n[0].upper() + n[1:], round(x - X0), round(y - Y0)] for n, i, x, y in json.load(open(D + '/lieux.json')) if dedans(x, y)); json.dump(lieux, open(ICI + '/lieux.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    from shapely.geometry import LineString; from shapely.ops import linemerge; P = {}; mots = []
    for i, l in json.load(open(D + '/routes.json')):
        if any(dedans(*q) for q in (l[0], l[len(l) // 2], l[-1])): P.setdefault(i, []).append(LineString(l))
    for i, S in sorted(P.items()):
        m = linemerge(S); m = list(m.geoms) if hasattr(m, 'geoms') else [m]
        for l in m:
            l = l.simplify(14 if i < 4 else 20); q = np.clip(np.rint((np.array(l.coords)[:, :2] - (X0, Y0)) / (2, 2.5)), 0, 65535).astype(int)
            if l.length > 120: mots += [i, len(q)] + q.ravel().tolist()
    np.array(mots, '<u2').tofile(ICI + '/routes.bin'); print(len(lieux), 'lieux-dits,', len(mots) * 2 // 1024, 'Ko de routes')
    # maisons et communes
    M = np.load(D + '/maisons.npy')[:, :2]; M = M[(M[:, 0] > X0) & (M[:, 0] < X1) & (M[:, 1] > Y0) & (M[:, 1] < Y1)]; i, j = ((M[:, 0] - X0) / PAS).astype(int), ((Y1 - M[:, 1]) / PAS).astype(int); q = com[j, i] > 0; M, i, j = M[q], i[q], j[q]; o = np.lexsort((i // 60, j // 60)); M, i, j = M[o], i[o], j[o]; cc = com[j, i]; m20, m26 = V['v2020'][j, i], V['v2026'][j, i]
    np.stack([(M[:, 0] - X0) / 2, (Y1 - M[:, 1]) / 2.5], 1).round().astype('<u2').tofile(ICI + '/maisons.bin'); G = shapely.coverage_simplify([shape(f['geometry']) for f in C], 90); K = json.load(open(D + '/catnat.json')); sortie = []; case = lambda x, y: (int((Y1 - y) / PAS), int((x - X0) / PAS)); publics, voirie = {}, np.zeros((len(C) + 1, 4)); TYPE = {k.replace("''", "'"): v for k, v in PUBLIC.items()}
    for t, n, x, y in json.load(open(D + '/publics.json')):
        if dedans(x, y): c = case(x, y); n = (n or t).strip(); publics.setdefault(int(com[c]), []).append([TYPE[t], n[0].upper() + n[1:], round(x - X0), round(y - Y0), int(V['v2026'][c])])
    for prive, l in json.load(open(D + '/voirie.json')):
        if prive: continue
        for a, b in zip(np.array(l, float)[:-1], np.array(l, float)[1:]):      # chaque tronçon, pas à pas d'une vingtaine de mètres
            d = float(np.hypot(*(b - a))); m = max(1, int(d / 30)); km = d / m * math.cos(math.atan(math.sinh((a[1] + b[1]) / 2 / 6378137))) / 1000
            for u in range(m):
                q = a + (b - a) * (u + .5) / m
                if X0 < q[0] < X1 and Y0 < q[1] < Y1: c = case(*q); voirie[com[c], V['v2026'][c]] += km
    LX = {}
    for _, n, x, y in lieux: LX.setdefault(int(com[case(x + X0, y + Y0)]), []).append((n, x, y))
    def quartiers(n, w):      # chaque maison compte pour le lieu-dit le plus proche dans sa commune
        if n not in LX or not w.any(): return []
        P = np.array([q[1:] for q in LX[n]], float); k = np.concatenate([((h[:, None] - P) ** 2).sum(2).argmin(1) for h in np.array_split(M[w] - (X0, Y0), max(1, int(w.sum()) // 2000))]); v = m26[w]; Q = [[LX[n][i][0], *LX[n][i][1:], int((k == i).sum()), int(((k == i) & (v == 3)).sum()), int(((k == i) & (v == 2)).sum())] for i in range(len(P))]
        return sorted([q for q in Q if q[4] + q[5]], key=lambda q: (-q[4], -q[5]))[:12]
    jour = lambda s: '-'.join(reversed(s.split('/')))
    for n, (f, geo) in enumerate(zip(C, G)):
        p = f['properties']; w = cc == n + 1; pts = shape(f['geometry']).representative_point(); arr = sorted({(jour(a['date_debut_evt']), jour(a['date_fin_evt'])) for a in K[p['code_insee']] if a['libelle_risque_jo'] == 'Sécheresse' and (np.datetime64(jour(a['date_fin_evt'])) - np.datetime64(jour(a['date_debut_evt']))).astype(int) > 25})
        h = M[w].mean(0) if w.sum() > 30 else (pts.x, pts.y); anneaux = [[[round(x - X0), round(y - Y0)] for x, y in r] for P in (mapping(geo)['coordinates'] if geo.geom_type == 'MultiPolygon' else [mapping(geo)['coordinates']]) for r in P]
        # surface de chaque niveau (km²), et mailles d'humidité de la commune : celles de son argile, ou toutes s'il n'y en a pas
        masque = com == n + 1; s = [[round(float(km2[masque & (V[v] == q)].sum()), 2) for q in range(4)] for v in CARTES]; yy, xx = np.nonzero(masque & (V['v2026'] >= 2) if (masque & (V['v2026'] >= 2)).any() else masque); e = np.c_[np.ones(len(xx)), (xx + .5) * PAS / 1e5, (Y1 - Y0 - (yy + .5) * PAS) / 1e5] @ aff; u, k = np.unique(np.rint(e[:, 1]).astype(int) * nx + np.rint(e[:, 0]).astype(int), return_counts=True); eaux = [[int(a), round(float(b / k.sum()), 3)] for a, b in zip(u, k) if b / k.sum() > .02]
        sortie.append(dict(b=sorted(publics.get(n + 1, []), key=lambda b: (-b[4], 'mesu'.index(b[0]), b[1])), r=[round(float(q), 1) for q in voirie[n + 1]], q=quartiers(n + 1, w), s=s, e=eaux, n=p['nom_officiel'], pop=p['population'], c=[round(float(h[0] - X0)), round(float(h[1] - Y0))], m=int(w.sum()), f=[int((m20[w] == 3).sum()), int((m26[w] == 3).sum())], y=[int((m20[w] == 2).sum()), int((m26[w] == 2).sum())], a=[[x[:7], y[:7]] for x, y in arr], g=anneaux))
    json.dump(sortie, open(ICI + '/communes.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    F = {'cadre': [X0, Y0, X1, Y1], 'debut': mois[0], 'mois': len(mois), 'eau': [int(nx), int(ny)], 'passage': [[round(float(v), 5) for v in l] for l in aff.T], 'moyenne': [round(float(v), 3) for v in moy], 'surface': surf, 'maisons': {'v2020': [int((m20 == q).sum()) for q in range(4)], 'v2026': [int((m26 == q).sum()) for q in range(4)]}}
    json.dump(F, open(ICI + '/argiles.json', 'w'), separators=(',', ':')); print(surf, F['maisons'], 'communes reconnues au moins une fois :', sum(bool(s['a']) for s in sortie), 'mailles', nx, ny, 'mois', mois[0], mois[-1])


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('prendre', 'faire'): sys.exit(__doc__)
    {'prendre': prendre, 'faire': faire}[sys.argv[1]](sys.argv[2])
