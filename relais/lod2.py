"""Bâtiments en LoD2 (toits en pente) pour une carte, à partir du LiDAR HD de l'IGN, reconstruits par Roofer (3DBAG).

  python3 relais/lod2.py baie -2.80 48.49 -2.72 48.54      # dossier de la carte, puis emprise en degrés (O S E N)

Pour chaque dalle LiDAR HD de 1 km touchant l'emprise : télécharge le nuage classé (COPC), les emprises de bâtiments
de la BD TOPO et la photo aérienne (25 cm), lance Roofer (LoD2.2), puis écrit dans <carte>/lod2/ :
  - XXXX_YYYY.bin  le maillage compact de la dalle (format plus bas), compressé en gzip ;
  - XXXX_YYYY.webp la photo de la dalle (50 cm), avec LOD2_PHOTO=1 : elle texture les toits en style réaliste ;
  - index.json     la liste des dalles, leur passage au Mercator, et les bâtiments reconstruits (pour masquer leurs
                   blocs extrudés de la BD TOPO).
Les fichiers téléchargés et la sortie de Roofer restent dans un dossier de travail (LOD2_TRAVAIL, /tmp/lod2 par défaut),
réutilisés si on relance. Roofer : https://github.com/3DBAG/roofer (binaire Linux de leurs versions publiées),
chemin dans ROOFER.

Format d'une dalle (petit-boutiste) : en-tête de 5 Uint32 — version (4), sommets des toits, indices des toits, sommets
des murs, indices des murs ; puis pour les toits puis les murs : x, y en Uint16 (pas de 2,5 cm, origine 300 m au sud-ouest
du coin de la dalle, en Lambert-93), z en Int16 (cm, au-dessus du sol du bâtiment), sol du bâtiment en Uint16 (dm,
altitude IGN69) ; les toits ajoutent l'usage puis le matériau du toit (2 × Uint8), les murs une couleur RVB (3 × Uint8) puis
l'usage ; enfin les indices en Uint32 ; après les murs, la couleur de chaque toit lue sur la photo, trois Uint8 par sommet
de toit (relais/teinte_toits.py).
Le sol est gardé à part pour suivre l'exagération du relief de la carte : altitude affichée = sol × exagération + z.
"""
import datetime, gzip, json, math, os, struct, subprocess, sys, urllib.parse, urllib.request
import numpy as np
import mapbox_earcut as earcut
from pyproj import Transformer

GEOPF = 'https://data.geopf.fr'
ROOFER = os.environ.get('ROOFER', '/home/claude/roofer-bin/bin/roofer')
TRAVAIL = os.environ.get('LOD2_TRAVAIL', '/tmp/lod2')
PAS, MARGE = 0.025, 300.0         # quantification des x, y (m) et marge sous le coin de la dalle

vers_l93 = Transformer.from_crs(4326, 2154, always_xy=True)
vers_geo = Transformer.from_crs(2154, 4326, always_xy=True)

# Murs : premier chiffre du code des fichiers fonciers. L'enduit blanc cassé est le cas courant en Bretagne, d'où le défaut.
MURS = {'1': (185, 173, 156), '2': (200, 168, 120), '3': (214, 210, 202), '4': (168, 85, 62), '5': (236, 230, 218), '6': (155, 118, 83)}
MUR_DEFAUT = (230, 223, 210)
# Usage du bâtiment (BD TOPO, usage_1), rangé en code : 0 pour indifférencié ou inconnu. socle/lod2.js a la même liste.
USAGES = ['Résidentiel', 'Commercial et services', 'Industriel', 'Agricole', 'Religieux', 'Sportif', 'Annexe']


UA = {'User-Agent': 'cartes-lod2/1.0 (+https://github.com/maieulgruget/cartes)'}   # le téléchargement de l'IGN refuse les requêtes sans


def lire_json(url, timeout=180):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return json.load(r)


def telecharger(url, chemin, timeout=900):
    if os.path.exists(chemin) and os.path.getsize(chemin) > 0:
        return
    tmp = chemin + '.part'
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r, open(tmp, 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b: break
            f.write(b)
    os.replace(tmp, chemin)


def dalles(o, s, e, n):
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'IGNF_LIDAR-HD_METADONNEE:metadata',
         'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'CRS:84', 'BBOX': f'{o},{s},{e},{n},CRS:84', 'COUNT': 1000}
    return [f['properties'] for f in lire_json(f'{GEOPF}/wfs/ows?' + urllib.parse.urlencode(p))['features']]


def batiments(x0, y0):
    sortie, debut = [], 0
    while True:
        p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BDTOPO_V3:batiment', 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'EPSG:2154', 'BBOX': f'{x0},{y0},{x0 + 1000},{y0 + 1000},EPSG:2154', 'COUNT': 5000, 'STARTINDEX': debut}
        lot = lire_json(f'{GEOPF}/wfs/ows?' + urllib.parse.urlencode(p))['features']
        sortie += lot; debut += len(lot)
        if len(lot) < 5000: return {'type': 'FeatureCollection', 'features': sortie}


def trianguler(poly):
    """poly : liste d'anneaux (tableaux n×3). Triangule dans le plan du polygone ; renvoie (sommets, indices)."""
    ext = poly[0]
    nrm = np.zeros(3)
    for i in range(len(ext)):                      # normale de Newell
        a, b = ext[i], ext[(i + 1) % len(ext)]
        nrm += [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]
    ax = int(np.argmax(np.abs(nrm)))
    garde = [k for k in range(3) if k != ax]
    pts = np.vstack(poly)
    fins = np.cumsum([len(r) for r in poly]).astype(np.uint32)
    tri = earcut.triangulate_float64(pts[:, garde].astype(np.float64), fins)
    tri = np.asarray(tri, dtype=np.uint32).reshape(-1, 3)
    # Earcut ne connaît pas l'orientation du plan : remettre les triangles dans le sens de la normale.
    if len(tri):
        a, b, c = pts[tri[0, 0]], pts[tri[0, 1]], pts[tri[0, 2]]
        if np.dot(np.cross(b - a, c - a), nrm) < 0: tri = tri[:, ::-1]
    return pts, tri.reshape(-1)


def convertir(chemin_cj, x0, y0):
    lignes = open(chemin_cj).read().split('\n')
    tete = json.loads(lignes[0]); sc, tr = np.array(tete['transform']['scale']), np.array(tete['transform']['translate'])
    toits = {'p': [], 'i': [], 'n': 0}; murs = {'p': [], 'c': [], 'i': [], 'n': 0}; faits = []
    for l in lignes[1:]:
        if not l.strip(): continue
        o = json.loads(l); V = np.array(o['vertices'], dtype=np.float64) * sc + tr
        bat = next(v for v in o['CityObjects'].values() if v['type'] == 'Building'); at = bat.get('attributes', {})
        parties = [g for v in o['CityObjects'].values() if v['type'] == 'BuildingPart' for g in v.get('geometry', []) if g['lod'] == '2.2']
        if not parties: continue
        # Un bâtiment à cheval sur deux dalles est rendu par Roofer dans les deux : il n'appartient qu'à celle qui contient
        # son centre (moyenne de ses sommets), pour n'être dessiné qu'une fois.
        idx = sorted({i for g in parties for surf in g['boundaries'][0] for ring in surf for i in ring})
        cx, cy = V[idx, 0].mean(), V[idx, 1].mean()
        if not (x0 <= cx < x0 + 1000 and y0 <= cy < y0 + 1000): continue
        # Sol du bâtiment : le point le plus bas de sa géométrie (rf_h_ground est exprimé dans un repère local de Roofer).
        sol = float(min(V[i][2] for g in parties for surf in g['boundaries'][0] for ring in surf for i in ring))
        mur = MURS.get(str(at.get('materiaux_des_murs') or '0')[:1], MUR_DEFAUT)
        usage = USAGES.index(at.get('usage_1')) + 1 if at.get('usage_1') in USAGES else 0
        toit = int(str(at.get('materiaux_de_la_toiture') or '0')[:1] or 0)   # 1 tuiles, 2 ardoises, 3 zinc ou aluminium, 4 béton, 0 inconnu
        faits.append(at['cleabs'])
        for g in parties:
            types = [s['type'] for s in g['semantics']['surfaces']]; vals = g['semantics']['values'][0]
            for k, surf in enumerate(g['boundaries'][0]):
                t = types[vals[k]] if vals[k] is not None else 'WallSurface'
                if t == 'GroundSurface': continue
                pts, tri = trianguler([V[r] for r in surf])
                if not len(tri): continue
                cible = toits if t == 'RoofSurface' else murs
                q = np.empty((len(pts), 6), dtype=np.float64); q[:, 4] = usage; q[:, 5] = toit
                q[:, 0] = np.round((pts[:, 0] - x0 + MARGE) / PAS); q[:, 1] = np.round((pts[:, 1] - y0 + MARGE) / PAS)
                q[:, 2] = np.round((pts[:, 2] - sol) * 100); q[:, 3] = round(sol * 10)
                cible['p'].append(q); cible['i'].append(tri + cible['n']); cible['n'] += len(pts)
                if cible is murs: murs['c'].append(np.tile(mur, (len(pts), 1)))
    def bloc(c, couleur):
        if not c['n']: return b'', 0, 0
        p = np.vstack(c['p']); i = np.concatenate(c['i']).astype('<u4')
        assert p[:, :2].min() >= 0 and p[:, :2].max() < 65536, 'bâtiment hors de la marge de la dalle'
        rec = [('x', '<u2'), ('y', '<u2'), ('z', '<i2'), ('s', '<u2')] + ([('r', 'u1'), ('g', 'u1'), ('b', 'u1'), ('u', 'u1')] if couleur else [('u', 'u1'), ('t', 'u1')])
        a = np.zeros(len(p), dtype=rec); a['x'], a['y'], a['z'], a['s'], a['u'] = p[:, 0], p[:, 1], p[:, 2], p[:, 3], p[:, 4]
        if not couleur: a['t'] = p[:, 5]
        if couleur:
            col = np.vstack(c['c']); a['r'], a['g'], a['b'] = col[:, 0], col[:, 1], col[:, 2]
        return a.tobytes() + i.tobytes(), len(p), len(i)
    bt, nvt, nit = bloc(toits, False); bm, nvm, nim = bloc(murs, True)
    return struct.pack('<5I', 4, nvt, nit, nvm, nim) + bt + bm, faits


def affine_mercator(x0, y0):
    """Passage du repère quantifié (u, v en pas de 2 cm) au Mercator de MapLibre (0..1), ajusté sur les 4 coins de la dalle."""
    def merc(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
    src, dst = [], []
    for dx in (0, 1000):
        for dy in (0, 1000):
            lon, lat = vers_geo.transform(x0 + dx, y0 + dy)
            src.append([(dx + MARGE) / PAS, (dy + MARGE) / PAS, 1]); dst.append(merc(lon, lat))
    A, *_ = np.linalg.lstsq(np.array(src), np.array(dst), rcond=None)
    lon, lat = vers_geo.transform(x0 + 500, y0 + 500)
    return [round(float(v), 15) for v in A.T.reshape(-1)], [round(lon, 6), round(lat, 6)]


def main():
    carte, o, s, e, n = sys.argv[1], *map(float, sys.argv[2:6])
    sortie = os.path.join(carte, 'lod2'); os.makedirs(sortie, exist_ok=True); os.makedirs(TRAVAIL, exist_ok=True)
    index_p = os.path.join(sortie, 'index.json')
    index = json.load(open(index_p)) if os.path.exists(index_p) else {'dalles': {}}
    env = dict(os.environ, GDAL_DATA=os.path.join(os.path.dirname(ROOFER), '..', 'share', 'gdal'), PROJ_DATA=os.path.join(os.path.dirname(ROOFER), '..', 'share', 'proj'))
    # Facultatif : LOD2_COMMUNE=<code INSEE> ne garde que les dalles qui touchent la commune (l'emprise donnée l'englobe),
    # élargie de LOD2_AUTOUR mètres si on veut une couronne autour.
    liste = dalles(o, s, e, n)
    if os.environ.get('LOD2_COMMUNE'):
        from shapely.geometry import shape, box
        p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'ADMINEXPRESS-COG.LATEST:commune', 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'EPSG:2154', 'CQL_FILTER': f"code_insee='{os.environ['LOD2_COMMUNE']}'"}
        com = shape(lire_json(f'{GEOPF}/wfs/ows?' + urllib.parse.urlencode(p))['features'][0]['geometry']).buffer(float(os.environ.get('LOD2_AUTOUR', 0)))   # LOD2_AUTOUR=<m> : élargit la commune, pour une couronne de dalles
        def touche(d): xk, yk = map(int, d['coordonnees_nw'].split('-')); return box(xk * 1000, (yk - 1) * 1000, xk * 1000 + 1000, yk * 1000).intersects(com)
        liste = [d for d in liste if touche(d)]
    print(len(liste), 'dalles')
    for d in sorted(liste, key=lambda d: d['coordonnees_nw']):
        xk, yk = map(int, d['coordonnees_nw'].split('-')); x0, y0 = xk * 1000, (yk - 1) * 1000; nom = f'{xk:04d}_{yk:04d}'
        if nom in index['dalles'] and not os.environ.get('LOD2_RECONVERTIR'): print(nom, 'déjà faite'); continue   # LOD2_RECONVERTIR=1 : refait les fichiers, sans relancer Roofer
        w = os.path.join(TRAVAIL, nom); os.makedirs(w, exist_ok=True)
        if not os.path.exists(os.path.join(w, 'bati.json')): json.dump(batiments(x0, y0), open(os.path.join(w, 'bati.json'), 'w'))
        # LOD2_MIN_BATI=<n> : laisse de côté les dalles de moins de n bâtiments (alpages, forêt), avant de télécharger leur nuage.
        nb = len(json.load(open(os.path.join(w, 'bati.json')))['features'])
        if nb < int(os.environ.get('LOD2_MIN_BATI', 0)): print(nom, 'laissée :', nb, 'bâtiments'); continue
        telecharger(d['url_npl'], os.path.join(w, 'pts.copc.laz'))
        photo = os.path.join(sortie, nom + '.webp')
        if os.environ.get('LOD2_PHOTO') and not os.path.exists(photo):   # LOD2_PHOTO=1 : la photo de la dalle (25 cm), pour texturer les toits ; la carte ne s'en sert plus
            q = {'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': 'ORTHOIMAGERY.ORTHOPHOTOS', 'STYLES': '', 'CRS': 'EPSG:2154',
                 'BBOX': f'{x0},{y0},{x0 + 1000},{y0 + 1000}', 'WIDTH': 4096, 'HEIGHT': 4096, 'FORMAT': 'image/jpeg'}   # relevée à 25 cm, réduite à 50 cm pour la carte (plus bas)
            telecharger(f'{GEOPF}/wms-r/wms?' + urllib.parse.urlencode(q), os.path.join(w, 'ortho.jpg'))
            from PIL import Image
            Image.open(os.path.join(w, 'ortho.jpg')).resize((2048, 2048), Image.LANCZOS).save(photo, quality=72, method=6)   # 2 048 px : 16 Mo de mémoire graphique par dalle au lieu de 64
        rs = os.path.join(w, 'roofer')
        if not any(f.endswith('.city.jsonl') for f in os.listdir(rs)) if os.path.isdir(rs) else True:
            os.makedirs(rs, exist_ok=True)
            subprocess.run([ROOFER, '-j', str(os.cpu_count() or 2), '--srs', 'EPSG:2154', '--id-attribute', 'cleabs', '--lod22',
                            os.path.join(w, 'pts.copc.laz'), os.path.join(w, 'bati.json'), rs], check=True, env=env, stdout=subprocess.DEVNULL)
        cj = next((os.path.join(rs, f) for f in os.listdir(rs) if f.endswith('.city.jsonl')), None)
        if not cj: print(nom, 'aucun bâtiment'); continue   # dalle de mer ou de champs : Roofer n'écrit rien
        binaire, faits = convertir(cj, x0, y0)
        open(os.path.join(sortie, nom + '.bin'), 'wb').write(gzip.compress(binaire, 9))
        import teinte_toits; teinte_toits.teinter(os.path.join(sortie, nom + '.bin'), teinte_toits.photo({'x0': x0, 'y0': y0}, photo))   # la vraie couleur de chaque toit
        A, centre = affine_mercator(x0, y0)
        index['dalles'][nom] = {'x0': x0, 'y0': y0, 'centre': centre, 'affine': A, 'batiments': sorted({c.replace('BATIMENT', '') for c in faits}),
                                'nuage': d['date_debut_acquisition'][:10]}
        index['format'] = 4; index['fait'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M')   # la carte demande les dalles avec cette date
        json.dump(index, open(index_p, 'w'), separators=(',', ':'))
        print(nom, len(faits), 'bâtiments,', round(os.path.getsize(os.path.join(sortie, nom + '.bin')) / 1e6, 2), 'Mo')


if __name__ == '__main__':
    main()
