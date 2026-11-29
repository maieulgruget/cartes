"""Aménagements cyclables locaux autour de Saint-Brieuc, pour le thème Vélo de la carte « baie ».

  python3 relais/velo_local.py

Écrit baie/velo-local.geojson : pistes cyclables, voies vertes et bandes cyclables de la BD TOPO de l'IGN (tronçons de
route qui portent un aménagement cyclable), lus auprès de la Géoplateforme, sans clé (Licence Ouverte). Les grands
itinéraires balisés (Vélomaritime, voie 8, Hentig Glas) restent dans baie/velo.geojson (relais/baie.py).

Deux classes :
  site  : séparé des voitures (piste cyclable, voie verte, vélorue) ;
  bande : le long de la chaussée (bande cyclable, aménagement mixte, double sens cyclable).
"""
import json, os, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, box

WFS = 'https://data.geopf.fr/wfs/ows'
EMPRISE = (-3.05, 48.27, -2.42, 48.70)   # la même que relais/baie.py
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'baie', 'velo-local.geojson')
SITE = {'Piste cyclable', 'Voie verte', 'Vélorue'}
CHAMPS = 'nature,nature_de_la_restriction,amenagement_cyclable_gauche,amenagement_cyclable_droit,nom_collaboratif_gauche,geometrie'


def lire():
    o, s, e, n = EMPRISE
    filtre = (f"BBOX(geometrie,{o},{s},{e},{n},'EPSG:4326') AND (amenagement_cyclable_gauche IS NOT NULL OR amenagement_cyclable_droit IS NOT NULL"
              " OR nature_de_la_restriction IN ('Piste cyclable','Voie verte','Vélorue','Aménagement mixte hors voie verte','Double sens cyclable non matérialisé'))")
    sortie, debut = [], 0
    while True:
        p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BDTOPO_V3:troncon_de_route', 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'CRS:84', 'COUNT': 5000, 'STARTINDEX': debut, 'PROPERTYNAME': CHAMPS, 'CQL_FILTER': filtre}
        req = urllib.request.Request(WFS + '?' + urllib.parse.urlencode(p), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
        with urllib.request.urlopen(req, timeout=180) as r:
            lot = json.load(r)['features']
        sortie += lot; debut += len(lot)
        if len(lot) < 5000:
            return sortie


def arrondir(g, k=5):
    def f(c): return [round(c[0], k), round(c[1], k)] if isinstance(c[0], (int, float)) else [f(x) for x in c]
    m = mapping(g); return {'type': m['type'], 'coordinates': f(m['coordinates'])}


def main():
    cadre, feats, compte = box(*EMPRISE), [], {'site': 0, 'bande': 0}
    for f in lire():
        pr, g = f['properties'], f.get('geometry')
        if not g: continue
        r = pr.get('nature_de_la_restriction') or ''
        k = 'site' if r in SITE or (pr.get('amenagement_cyclable_gauche') or pr.get('amenagement_cyclable_droit') or '') == 'Piste cyclable' else 'bande'
        geo = shape(g).intersection(cadre)
        if geo.is_empty: continue
        geo = geo.simplify(0.00003)
        feats.append({'type': 'Feature', 'properties': {'k': k}, 'geometry': arrondir(geo)}); compte[k] += 1
    print(len(feats), 'tronçons :', compte)
    if len(feats) < 50:
        raise SystemExit('relevé presque vide : fichier précédent gardé')
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump({'type': 'FeatureCollection', 'source': 'IGN, BD TOPO (Licence Ouverte)', 'features': feats}, s, separators=(',', ':'))


if __name__ == '__main__':
    main()
