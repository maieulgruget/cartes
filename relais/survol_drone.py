#!/usr/bin/env python3
"""Où un drone de loisir a le droit de voler à La Réunion, et jusqu'à quelle hauteur (reunion/survol-drone.json).

    python3 relais/survol_drone.py          (une minute ; demande shapely, pyproj)

Trois sources, réunies en une seule carte sans recouvrement : en chaque lieu, la règle la plus sévère.
 1. La carte officielle des restrictions UAS (catégorie ouverte), Géoplateforme, couche TRANSPORTS.DRONES.RESTRICTIONS, édition de
    juin 2026 pour ce relevé : aérodromes, hélistations, agglomérations, zones aériennes. Elle ne couvre pas les interdictions temporaires.
 2. Le Parc national (relais/survol-parc-reunion.json, réglementation en vigueur au 1er janvier 2023, plateforme carto-tec-tec) : le
    contour du cœur, et le nom de chaque zone interdite. La liste du site du Parc, relue le 26 décembre 2026, est la même.
 3. La réserve naturelle marine (patrinat_rnn) : survol interdit sous 300 m.
Chaque objet porte h, la hauteur permise (0 : interdit ; 30, 50, 60, 100 ; 120 en cœur de Parc), g, le genre de règle, et n, son nom.
À refaire quand la carte officielle change d'édition (deux ou trois fois par an)."""
import json, os, urllib.parse, urllib.request
from pyproj import Transformer
from shapely import transform
from shapely.geometry import Polygon, mapping, shape
from shapely.ops import unary_union

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOITE = '55.1,-21.5,56.0,-20.8'
ALLER = Transformer.from_crs(4326, 2975, always_xy=True).transform; RETOUR = Transformer.from_crs(2975, 4326, always_xy=True).transform
# Simplification des contours, en mètres, et plus petit morceau gardé, en m² : fin là où l'on vole, plus gros pour les villes.
FIN = dict(parc=(5, 1500), marine=(8, 1500), aerodrome=(10, 4000), zone=(10, 4000), agglo=(18, 15000), limite=(12, 8000), coeur=(12, 8000))
# Les noms du fichier du Parc sont ceux des anciens textes : en clair.
NOMS = {'Ex RN Roche Ecrite': 'Massif de la Roche Écrite', 'Ex APPB Pétrel de Barau': 'Pétrel de Barau, zone protégée', 'APPB Pétrel noir ++': 'Pétrel noir, zone protégée', 'Langevin 1': 'Remparts de Langevin', 'Langevin 2': 'Remparts de Langevin',
        'Remparts 1': 'Remparts protégés', 'Remparts 2': 'Remparts protégés', 'Col des Boeufs': 'Col des Bœufs', "Parking Sentier Dos d'Ane": "Sentier de Dos d'Âne", 'Kiosque de Dos d’Ane (dit Cap Noir)': 'Cap Noir', 'Roche Ecrite': 'Sommet de la Roche Écrite',
        'Col de bellevue': 'Col de Bellevue', 'Sommet du Piton de la Fournaise (Belvédère)': 'Piton de la Fournaise', 'Point de vue du Trou de fer': 'Point de vue du Trou de Fer', "Point de vue sur Salazie depuis le Gite de Bélouve": 'Gîte de Bélouve',
        'Point de vue Notre Dame de la Paix': 'Notre-Dame de la Paix', 'Point de vue Grand étang': 'Point de vue du Grand Étang', 'Point de vue Takamaka': 'Point de vue de Takamaka', 'Point de vue cratère Commerson': 'Cratère Commerson', 'Point de vue sur la cascade du chien': 'Cascade du Chien'}


def plan(g, f):
    import numpy as np
    return transform(g, lambda c: np.column_stack(f(c[:, 0], c[:, 1])))


def wfs(couche):
    q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES=couche, OUTPUTFORMAT='application/json', SRSNAME='CRS:84', BBOX=BOITE + ',CRS:84', COUNT=2000)
    with urllib.request.urlopen('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(q), timeout=120) as r: j = json.load(r)
    assert len(j['features']) == j.get('numberMatched', len(j['features'])), 'liste tronquée'
    return [(plan(shape(f['geometry']).buffer(0), ALLER), f['properties']) for f in j['features']]


def main():
    uas = wfs('TRANSPORTS.DRONES.RESTRICTIONS:carte_restriction_drones_lf'); rnn = wfs('patrinat_rnn:rnn')
    parc = [(plan(shape(f['geometry']).buffer(0), ALLER), f['properties']) for f in json.load(open(os.path.join(DEPOT, 'relais', 'survol-parc-reunion.json')))['features']]
    hauteur = lambda p: 0 if p['limite'].startswith('Vol interdit') else int(''.join(c for c in p['limite'] if c.isdigit()))
    remarque = lambda p: p.get('remarque') or ''
    regles = []   # (h, genre, nom, géométrie), de la plus précise à la plus générale : la première qui couvre un lieu l'emporte à hauteur égale
    noms = {}
    for g, p in parc:
        if p['r'] == 'interdit': noms.setdefault(NOMS.get(p['n'], p['n']), []).append(g)
    for n, l in noms.items(): regles.append((0, 'parc', n, unary_union(l)))
    regles.append((0, 'marine', 'Réserve marine', unary_union([g for g, p in rnn if p.get('marin') == 'M'])))
    inter = [(g, remarque(p)) for g, p in uas if hauteur(p) == 0]
    regles.append((0, 'aerodrome', 'Aérodrome ou hélistation', unary_union([g for g, r in inter if 'référence' in r])))
    regles.append((0, 'zone', 'Zone aérienne interdite', unary_union([g for g, r in inter if not r])))
    regles.append((0, 'agglo', 'Agglomération', unary_union([g for g, r in inter if 'agglom' in r])))
    for h in sorted({hauteur(p) for _, p in uas} - {0}): regles.append((h, 'limite', f'{h} m au plus', unary_union([g for g, p in uas if hauteur(p) == h])))
    regles.append((120, 'coeur', 'Cœur du Parc national', unary_union([g for g, p in parc if p['r'] != 'interdit'])))
    pris, out = None, []
    for h, genre, nom, g in regles:
        fin, petit = FIN[genre]; r = g.buffer(fin / 2).buffer(-fin / 2).simplify(fin).buffer(0)
        if pris is not None: r = r.difference(pris)
        pris = r if pris is None else unary_union([pris, r])
        r = r.buffer(-2).buffer(2); morceaux = [q for q in (r.geoms if hasattr(r, 'geoms') else [r]) if q.area > petit]
        if not morceaux: continue
        r = unary_union([Polygon(q.exterior, [t for t in q.interiors if Polygon(t).area > petit]) for q in morceaux]).simplify(fin / 2); print(f'{h:4d} m  {genre:10s} {nom[:44]:44s} {r.area / 1e6:8.2f} km²')
        geo = mapping(plan(r, RETOUR)); polys = [geo['coordinates']] if geo['type'] == 'Polygon' else geo['coordinates']
        out.append(dict(type='Feature', properties=dict(h=h, g=genre, n=nom), geometry=dict(type='MultiPolygon', coordinates=[[[[round(x, 5), round(y, 5)] for x, y in a] for a in p] for p in polys])))
    f = os.path.join(DEPOT, 'reunion', 'survol-drone.json'); json.dump(dict(type='FeatureCollection', edition='juin 2026', features=out), open(f, 'w'), ensure_ascii=False, separators=(',', ':')); print(len(out), 'objets,', os.path.getsize(f) // 1024, 'Ko')


if __name__ == '__main__': main()
