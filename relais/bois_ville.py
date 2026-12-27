"""Bois des environs d'une ville, pour une carte de champignons : peuplements, et où l'on peut cueillir.

  python3 relais/bois_ville.py viroflay 1.95 48.70 2.28 48.92

Lit, sur l'emprise donnée (ouest, sud, est, nord), les données ouvertes de l'IGN (Géoplateforme, WFS) et écrit :
  <carte>/foret.json   les peuplements de la BD Forêt, au format compact de foret_compacte.py, châtaigniers à part ;
  <carte>/acces.json   les forêts publiques de la BD TOPO (types « domaniale » ou « autre », avec leur nom), les enceintes
                       militaires (« militaire »), et « routes » : les grandes routes (importance 1 à 3) qui passent en surface
                       dans une forêt publique ou à moins de 60 m d'elle. Les tunnels (A86, A13) sont laissés de côté.
Lu par socle/champignons.js (options foret et acces). À relancer quand l'IGN met à jour ses données ; rien n'est planifié.
"""
import json, math, os, re, sys, urllib.parse, urllib.request
import shapely
from shapely.geometry import MultiPolygon, box, mapping, shape
from shapely.ops import linemerge, unary_union
from foret_compacte import compacter, ecrire

WFS = 'https://data.geopf.fr/wfs/ows?'
ICI = os.path.dirname(os.path.abspath(__file__))


def lire(couche, b, filtre=None):
    sortie, debut = [], 0
    while True:
        q = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': couche, 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'CRS:84', 'COUNT': 1000, 'STARTINDEX': debut}
        if filtre: q['CQL_FILTER'] = f'{filtre} AND BBOX(geometrie,{b[1]},{b[0]},{b[3]},{b[2]})'
        else: q['BBOX'] = ','.join(map(str, b)) + ',CRS:84'
        with urllib.request.urlopen(WFS + urllib.parse.urlencode(q), timeout=120) as r: f = json.load(r)['features']
        sortie += f; debut += 1000
        if len(f) < 1000: return sortie


def groupe(p):
    """Le même classement que socle/champignons.js."""
    e, t = p.get('essence') or '', p.get('tfv') or ''
    if 'feuillus prépondérants' in t: return 'mixte_f'
    if 'conifères prépondérants' in t: return 'mixte_c'
    if e == 'Hêtre': return 'hetre'
    if e.startswith('Chênes décidus'): return 'chene'
    if e == 'Châtaignier': return 'chataignier'
    if e == 'Sapin, épicéa': return 'sapin'
    if e.startswith('Pin'): return 'pin'
    if e == 'Mixte': return 'mixte_f'
    if re.search('Conifères|Mélèze|Douglas', e): return 'coniferes'
    return 'ouvert' if not e or re.search('NC|NR', e) else 'feuillus'


def nom(t):
    """« Forêt Domaniale de Versailles » devient « Forêt domaniale de Versailles »."""
    if 'Domaine National' in t: return 'Domaine national' + t.split('Domaine National', 1)[1]
    return re.sub('Domaniale|Départementale|Communale|Régionale|Domaine', lambda m: m[0].lower(), t)


def main():
    carte, b = sys.argv[1], tuple(map(float, sys.argv[2:6])); boite = box(*b)
    kx, ky = 111320 * math.cos(math.radians((b[1] + b[3]) / 2)), 111320
    metres = lambda g: shapely.transform(shapely.force_2d(g), lambda c: c * [kx, ky]); degres = lambda g: shapely.transform(g, lambda c: c / [kx, ky])

    def entite(g, pr, tol):
        s = metres(g).simplify(tol).buffer(0); ps = [p for p in getattr(s, 'geoms', [s]) if p.geom_type == 'Polygon' and p.area > 400]
        return {'type': 'Feature', 'properties': pr, 'geometry': json.loads(json.dumps(mapping(degres(MultiPolygon(ps)))))} if ps else None

    foret = []
    for x in lire('LANDCOVER.FORESTINVENTORY.V2:formation_vegetale', b):
        g = shape(x['geometry']).buffer(0)
        if g.intersects(boite): foret.append(entite(g, {'g': groupe(x['properties']), 't': x['properties']['tfv'].replace('\x92', '’')}, 3))
    foret = [f for f in foret if f]

    zones = []
    for x in lire('BDTOPO_V3:foret_publique', b):
        g, n = shape(x['geometry']).buffer(0), x['properties']['toponyme'] or 'Forêt publique'
        # Un domaine national est un parc, avec son propre règlement : il n'est pas rangé avec les forêts domaniales.
        if g.intersects(boite): zones.append(entite(g.intersection(boite.buffer(0.01)), {'g': 'domaniale' if x['properties']['nature'] == 'Forêt domaniale' and 'Domaine National' not in n else 'autre', 't': nom(n)}, 4))
    zones = [z for z in zones if z]; publiques = unary_union([metres(shape(z['geometry'])) for z in zones])
    for x in lire('BDTOPO_V3:zone_d_activite_ou_d_interet', b, "nature IN ('Enceinte militaire','Champ de tir','Camp militaire non clos')"):
        z = entite(shape(x['geometry']), {'g': 'militaire', 't': ''}, 4)
        if z: zones.append(z)

    abords, lignes = publiques.buffer(60), []
    for x in lire('BDTOPO_V3:troncon_de_route', b, "importance IN ('1','2','3')"):
        if str(x['properties']['position_par_rapport_au_sol']).startswith('-'): continue
        g = metres(shape(x['geometry'])).intersection(abords); lignes += [l for l in getattr(g, 'geoms', [g]) if l.geom_type == 'LineString' and not l.is_empty]
    m = linemerge(lignes); routes = []
    for l in getattr(m, 'geoms', [m]):
        if l.length < 5: continue
        a, x0, y0 = [], 0, 0
        for c in degres(l.simplify(4)).coords: i, j = round(c[0] * 1e5), round(c[1] * 1e5); a += [i - x0, j - y0]; x0, y0 = i, j
        routes.append(a)

    d = os.path.join(ICI, '..', carte); os.makedirs(d, exist_ok=True)
    ecrire(foret, os.path.join(d, 'foret.json'))
    acces = compacter(zones); acces['routes'] = routes
    with open(os.path.join(d, 'acces.json'), 'w') as s: json.dump(acces, s, ensure_ascii=False, separators=(',', ':'))
    print(f'{carte} : {len(foret)} peuplements, {len(zones)} forêts publiques et enceintes, {len(routes)} routes')


if __name__ == '__main__': main()
