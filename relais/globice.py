"""Maquette de carte pour Globice (dossier globice/) : fond de plan plat et fichiers de données d'exemple.

  python3 relais/globice.py

Écrit, à partir de ce que le dépôt a déjà :
  globice/fond.json                 le fond de plan : Plan IGN (tuiles vectorielles de la Géoplateforme), réduit à ce qui
                                    sert une carte de la mer (côte, mer, récifs, isobathes, villes, caps et baies, routes
                                    principales, réserve marine), sans relief ni ombrage, d'après socle/style-gris.json ;
  globice/donnees/observations.csv  les rencontres publiées par Globice sur Sextant (2008-2018), reprises de
                                    reunion/baleines.json, au format que la carte attend d'un export de l'association ;
  globice/donnees/effort.csv        la grille de prospection de 2 km (2008-2022) : kilomètres parcourus et rencontres
                                    par espèce dans chaque maille.

Ce script sert au dépôt, pas à Globice : une fois la carte remise, l'association remplace les deux CSV par ses propres
exports, et rien d'autre n'a à tourner.
"""
import csv, json, os

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.join(ICI, '..')
SORTIE = os.path.join(RACINE, 'globice')

TERRE, MER, BORD, TEXTE, TEXTE_MER = '#f3f1ec', '#dce9f1', '#b9c9d4', '#4a5560', '#5f7d93'

# Couches du style gris gardées, avec leur nouvelle couleur. Tout le reste (relief, courbes de niveau, bâti, chemins,
# végétation, bornes…) est retiré : la carte parle de la mer.
GARDE = {
    'hydro surfacique': {'fill-color': MER, 'fill-outline-color': MER},
    'hydro surfacique Lagon': {'fill-color': '#cfe4ec'},
    'ocs - Recif Corail': {'fill-color': '#c9dfe6'},
    'zone batie': {'fill-color': '#e6e2da'},
    'oro - courbe et cuvette bathymetrique': {'line-color': '#a9c3d4', 'line-width': 0.8},
    'Routier a niveau - filet interieur - autoroute': {'line-color': '#ffffff'},
    'Routier a niveau - filet interieur - route principale': {'line-color': '#ffffff'},
    'Routier a niveau - filet interieur - route regionale': {'line-color': '#fbfaf7'},
    'limite zone naturelle - Parc marin': {'line-color': '#6f93ab'},
    'toponyme - hydro ponc ocean': {'text-color': TEXTE_MER},
    'toponyme - hydro ponc 1': {'text-color': TEXTE_MER},
    'toponyme - hydro ponc 2': {'text-color': TEXTE_MER},
    'toponyme - hydro ponc 2B': {'text-color': TEXTE_MER},
    'toponyme - hydro ponc 3': {'text-color': TEXTE_MER},
    'toponyme - hydro lineaire 1': {'text-color': TEXTE_MER},
    'toponyme - hydro lineaire 2': {'text-color': TEXTE_MER},
    'toponyme - hydro lineaire ocean': {'text-color': TEXTE_MER},
    'toponyme - oro ponc 1': {'text-color': TEXTE},
    'toponyme - oro ponc 2': {'text-color': TEXTE},
    'toponyme - oro ponc 3': {'text-color': TEXTE},
    'toponyme - limite parc marin': {'text-color': '#6f93ab'},
    'toponyme localite importance 1': {'text-color': TEXTE},
    'toponyme localite importance 2': {'text-color': TEXTE},
    'toponyme localite importance 3': {'text-color': TEXTE},
    'toponyme localite importance 4': {'text-color': TEXTE},
    'toponyme localite importance 5': {'text-color': TEXTE},
    'toponyme localite importance 6et7 - Special DOM': {'text-color': TEXTE},
}


def fond():
    s = json.load(open(os.path.join(RACINE, 'socle', 'style-gris.json'), encoding='utf-8'))
    # La mer est le fond de la carte ; la terre, le contour de l'île (terre.geojson, voir terre()).
    couches = [{'id': 'mer', 'type': 'background', 'paint': {'background-color': MER}},
               {'id': 'terre', 'type': 'fill', 'source': 'terre', 'paint': {'fill-color': TERRE}},
               {'id': 'cote', 'type': 'line', 'source': 'terre', 'paint': {'line-color': BORD, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 14, 1.2]}}]
    for l in s['layers']:
        if l['id'] not in GARDE: continue
        l = json.loads(json.dumps(l))
        l.setdefault('paint', {}).update(GARDE[l['id']])
        if l['id'] == 'hydro surfacique': l['filter'] = ['in', 'symbo', 'SURFACE_D_EAU', 'BASSIN']   # la mer du Plan IGN s'arrête à un rectangle
        if l['type'] == 'symbol':
            l['paint']['text-halo-color'] = 'rgba(255,255,255,0.7)'
            l['layout'].pop('icon-image', None)   # pas de pictogrammes de localité : un nom suffit
        couches.append(l)
    manque = set(GARDE) - {l['id'] for l in couches}
    if manque: raise SystemExit(f'couches absentes du style gris : {manque}')
    style = {'version': 8, 'name': 'Globice — fond plat', 'glyphs': s['glyphs'], 'sources': dict(s['sources'], terre={'type': 'geojson', 'data': 'terre.geojson'}), 'layers': couches}
    with open(os.path.join(SORTIE, 'fond.json'), 'w', encoding='utf-8') as f:
        json.dump(style, f, ensure_ascii=False, indent=1)
    print('fond.json :', len(couches), 'couches')


TERRE_WFS = ('https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json'
             '&typeNames=ADMINEXPRESS-COG.LATEST:departement&cql_filter=code_insee=%27974%27&srsName=EPSG:4326')


def simplifier(pts, tol):
    """Douglas-Peucker, en degrés : garde la forme de la côte à quelques mètres près."""
    if len(pts) < 3: return pts
    garde, pile = [False] * len(pts), [(0, len(pts) - 1)]
    garde[0] = garde[-1] = True
    while pile:
        a, b = pile.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1; l2 = dx * dx + dy * dy or 1e-18
        imax, dmax = None, tol
        for i in range(a + 1, b):
            x, y = pts[i]
            t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / l2))
            dist = ((x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2) ** 0.5
            if dist > dmax: imax, dmax = i, dist
        if imax is not None:
            garde[imax] = True; pile += [(a, imax), (imax, b)]
    return [p for p, g in zip(pts, garde) if g]


def terre():
    """Le contour de l'île (Admin Express de l'IGN), pour peindre la terre : le Plan IGN n'a pas de polygone de terre,
    son fond couvre toute la tuile et sa mer s'arrête à un rectangle autour de l'île."""
    import urllib.request
    with urllib.request.urlopen(TERRE_WFS, timeout=120) as r:
        g = json.load(r)['features'][0]['geometry']
    polys = [[[[round(x, 5), round(y, 5)] for x, y in simplifier(anneau, 0.00004)] for anneau in p] for p in g['coordinates']]
    with open(os.path.join(SORTIE, 'terre.geojson'), 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'nom': 'La Réunion'},
                   'geometry': {'type': 'MultiPolygon', 'coordinates': polys}}]}, f, separators=(',', ':'))
    print('terre.geojson :', sum(len(a) for p in polys for a in p), 'sommets')


ESPECES = {'B': 'Baleine à bosse', 'I': "Grand dauphin de l'Indo-Pacifique", 'L': 'Dauphin à long bec',
           'G': 'Grand dauphin', 'T': 'Dauphin tacheté', 'R': 'Autre espèce'}


def donnees():
    d = json.load(open(os.path.join(RACINE, 'reunion', 'baleines.json'), encoding='utf-8'))
    lib = lambda k: '' if k is None else d['libelles'][k]
    os.makedirs(os.path.join(SORTIE, 'donnees'), exist_ok=True)
    with open(os.path.join(SORTIE, 'donnees', 'observations.csv'), 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, delimiter=';')
        w.writerow(['date', 'heure', 'espece', 'latitude', 'longitude', 'nombre', 'adultes', 'immatures', 'petits',
                    'activite', 'formation', 'reaction', 'bateaux', 'photo_id', 'distance_cote_m', 'cadre'])
        n = 0
        for lon, lat, e, an, mois, nb, petits, x in sorted(d['obs'], key=lambda o: (o[3], o[4], o[7][0] or 0, o[7][1] or '')):
            v = lambda i: '' if x[i] is None else x[i]
            w.writerow([f'{an}-{mois:02d}-{x[0]:02d}', x[1] or '', ESPECES[e], f'{lat:.3f}', f'{lon:.3f}', nb or '',
                        v(5), v(6), petits or '', lib(x[2]), lib(x[3]), lib(x[4]), v(7), 'oui' if x[8] else '', v(9), lib(x[10])])
            n += 1
    print('observations.csv :', n, 'rencontres')
    # La grille : colonnes 3 à 7 du fichier = rencontres par espèce (ordre de « col » dans reunion/baleines-theme.js).
    # Les « autres espèces » n'ont pas de colonne dans la grille publiée.
    cols = [(ESPECES['B'], 3), (ESPECES['L'], 4), (ESPECES['T'], 5), (ESPECES['G'], 6), (ESPECES['I'], 7)]
    with open(os.path.join(SORTIE, 'donnees', 'effort.csv'), 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, delimiter=';')
        w.writerow(['longitude', 'latitude', 'km_parcourus'] + [n for n, _ in cols])
        for c in d['grille']:
            w.writerow([f'{c[0]:.4f}', f'{c[1]:.4f}', c[2]] + [c[k] for _, k in cols])
    print('effort.csv :', len(d['grille']), 'mailles')


if __name__ == '__main__':
    os.makedirs(SORTIE, exist_ok=True)
    terre()
    fond()
    donnees()
