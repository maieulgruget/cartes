"""Forêts des cartes de champignons, au format compact lu par socle/champignons.js.

  python3 relais/foret_compacte.py semnoz/foret.geojson semnoz/foret.json

Entrée : un GeoJSON de peuplements (propriétés g : groupe, t : type de la BD Forêt). Sortie :
  { "types": [[g, t], …], "f": [[n° du type, [polygones [anneaux [dx, dy, dx, dy…]]]], …] }
Les coordonnées sont des entiers, au cent millième de degré (un mètre environ), écrites en écarts d'un point au suivant ;
le premier point est absolu, le dernier (qui répète le premier) est omis. Aucun point n'est retiré : même tracé, trois
fois moins de texte à lire et deux fois moins à télécharger.
"""
import json, sys


def compacter(features):
    types, sortie = [], []
    for f in features:
        cle = [f['properties']['g'], f['properties']['t']]
        if cle not in types: types.append(cle)
        g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        mp = []
        for poly in polys:
            anneaux = []
            for anneau in poly:
                a, x, y = [], 0, 0
                for c in anneau[:-1]:
                    i, j = round(c[0] * 1e5), round(c[1] * 1e5); a += [i - x, j - y]; x, y = i, j
                anneaux.append(a)
            mp.append(anneaux)
        sortie.append([types.index(cle), mp])
    return {'types': types, 'f': sortie}


def ecrire(features, chemin):
    with open(chemin, 'w') as s: json.dump(compacter(features), s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    ecrire(json.load(open(sys.argv[1]))['features'], sys.argv[2])
