"""Données fournies avec la carte « baie » (Saint-Brieuc) : forêts et itinéraires cyclables.

  python3 relais/baie.py

Écrit baie/foret.geojson (BD Forêt V2 de l'IGN, peuplements regroupés comme sur les autres cartes de champignons,
contours simplifiés à 8 m) et baie/velo.geojson (itinéraires cyclables de la BD TOPO : véloroutes et voies vertes,
découpés à l'emprise, simplifiés à 5 m). Les deux se lisent auprès de la Géoplateforme, sans clé.
"""
import json, re, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, box
from shapely.ops import linemerge

WFS = 'https://data.geopf.fr/wfs/ows'
EMPRISE = (-3.05, 48.27, -2.42, 48.70)   # de Binic à Erquy, et l'arrière-pays jusqu'à la forêt de Lorge et Moncontour

def lire(couche, emprise, champs=None):
    sortie, debut = [], 0
    while True:
        p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': couche, 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'CRS:84', 'BBOX': ','.join(map(str, emprise)) + ',CRS:84', 'COUNT': 2000, 'STARTINDEX': debut}
        if champs: p['PROPERTYNAME'] = champs
        with urllib.request.urlopen(WFS + '?' + urllib.parse.urlencode(p), timeout=120) as r: lot = json.load(r)['features']
        sortie += lot; debut += len(lot)
        if len(lot) < 2000: return sortie

def groupe(pr):
    e, t = pr.get('essence') or '', pr.get('tfv') or ''
    if 'feuillus prépondérants' in t: return 'mixte_f'
    if 'conifères prépondérants' in t: return 'mixte_c'
    if e == 'Hêtre': return 'hetre'
    if e.startswith('Chênes décidus'): return 'chene'
    if e == 'Sapin, épicéa': return 'sapin'
    if e.startswith('Pin'): return 'pin'
    if e == 'Mixte': return 'mixte_f'
    if re.search('Conifères|Mélèze|Douglas', e): return 'coniferes'
    if re.search('NC|NR', e) or not e: return 'ouvert'
    return 'feuillus'

def arrondir(g, n=5):
    def f(c): return [round(c[0], n), round(c[1], n)] if isinstance(c[0], (int, float)) else [f(x) for x in c]
    m = mapping(g); return {'type': m['type'], 'coordinates': f(m['coordinates'])}

cadre = box(*EMPRISE)
forets = []
for f in lire('LANDCOVER.FORESTINVENTORY.V2:formation_vegetale', EMPRISE, 'essence,tfv,geom'):
    g = shape(f['geometry']).buffer(0).intersection(cadre).simplify(0.00008)
    if g.is_empty or g.geom_type not in ('Polygon', 'MultiPolygon'): continue
    forets.append({'type': 'Feature', 'properties': {'g': groupe(f['properties']), 't': f['properties'].get('tfv')}, 'geometry': arrondir(g)})
json.dump({'type': 'FeatureCollection', 'features': forets}, open('baie/foret.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(forets), 'peuplements')

velos = []
for f in lire('BDTOPO_V3:itineraire_autre', EMPRISE):
    pr = f['properties']
    if pr.get('nature') != 'Itinéraire cyclable' or not f.get('geometry'): continue
    g = shape(f['geometry']).intersection(cadre)
    if g.is_empty: continue
    if g.geom_type == 'MultiLineString': g = linemerge(g)
    g = g.simplify(0.00005)
    velos.append({'type': 'Feature', 'properties': {'nom': pr.get('toponyme'), 'numero': pr.get('numero')}, 'geometry': arrondir(g)})
json.dump({'type': 'FeatureCollection', 'features': velos}, open('baie/velo.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(velos), 'itinéraires cyclables :', [v['properties']['nom'] for v in velos])
