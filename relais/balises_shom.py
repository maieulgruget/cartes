"""Balises de la carte Voile, d'après le Shom : relève le balisage officiel (bouées et balises latérales, cardinales, de
danger isolé, d'eaux saines et spéciales, et les feux) de la côte méditerranéenne française, Corse comprise, et l'écrit
dans voile/balises.json, au format que la carte lit déjà (voir relais/balises.py, la même chose depuis OpenStreetMap).

  python3 relais/balises_shom.py

Source : Shom, base « Balisage » diffusée en WFS (BALISAGE_BDD_WFS), Licence Ouverte. Chaque bouée ou balise renvoie à
son feu par identifiant : le feu est décrit sur la marque ; les feux seuls (phares, feux de port) deviennent des « feu ».
Si le relevé revient presque vide, le fichier précédent est gardé (le script sort en erreur)."""
import datetime, json, os, sys, urllib.parse, urllib.request
from collections import Counter

WFS = 'https://services.data.shom.fr/INSPIRE/wfs'
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'voile', 'balises.json')
# Emprises (sud, ouest, nord, est), comme relais/balises.py : le continent de Cerbère à Menton, puis la Corse.
ZONES = [(42.30, 2.90, 43.85, 7.70), (41.25, 8.40, 43.10, 9.70)]
DANGERS = {'roche', 'epave', 'isole'}
# Codes S-57 : catégorie latérale (1 bâbord, 2 tribord, en région A), cardinale (1 N, 2 E, 3 S, 4 O), rythme et couleur des feux.
LATERALE = {1: 'babord', 2: 'tribord'}
CARDINALE = {1: 'nord', 2: 'est', 3: 'sud', 4: 'ouest'}
COUCHES = {'boylat': 'lat', 'bcnlat': 'lat', 'boycar': 'car', 'bcncar': 'car', 'boyisd': 'isole', 'bcnisd': 'isole',
           'boysaw': 'saines', 'boyspp': 'speciale', 'bcnspp': 'speciale'}
RYTHMES = {1: 'F', 2: 'Fl', 3: 'LFl', 4: 'Q', 5: 'VQ', 6: 'UQ', 7: 'Iso', 8: 'Oc', 9: 'IQ', 10: 'IVQ', 11: 'IUQ', 12: 'Mo',
           13: 'FFl', 14: 'Fl+LFl', 15: 'Oc+Fl', 16: 'FLFl', 17: 'Al.Oc', 18: 'Al.LFl', 19: 'Al.Fl', 20: 'Al', 25: 'Q+LFl', 26: 'VQ+LFl', 27: 'UQ+LFl', 28: 'Al', 29: 'Al.FFl'}
COULEURS = {'1': 'blanc', '3': 'rouge', '4': 'vert', '6': 'jaune', '11': 'orange'}
UA = {'User-Agent': 'cartes-voile (github.com/maieulgruget/cartes)'}


def couche(nom):
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BALISAGE_BDD_WFS:' + nom, 'OUTPUTFORMAT': 'application/json', 'COUNT': 50000}
    with urllib.request.urlopen(urllib.request.Request(WFS + '?' + urllib.parse.urlencode(p), headers=UA), timeout=300) as r:
        return json.load(r)['features']


def dedans(lon, lat):
    return any(s <= lat <= n and o <= lon <= e for s, o, n, e in ZONES)


def decrire(f):
    """Rythme, couleur, période, portée d'un feu, à la manière des cartes : « Fl(4) jaune, 15 s, 1 mille »."""
    p = f['properties']
    r = RYTHMES.get(p.get('litchr'), '') + (p.get('siggrp') or '' if p.get('siggrp') not in ('()', '(1)') else '')
    c = ', '.join(COULEURS.get(x, '') for x in str(p.get('colour') or '').split(',') if COULEURS.get(x))
    per = f"{p['sigper']:g} s" if p.get('sigper') else ''
    port = f"{p['valnmr']:g} mille{'s' if p['valnmr'] >= 2 else ''}" if p.get('valnmr') else ''
    return ', '.join(x for x in (f'{r} {c}'.strip(), per, port) if x), p.get('valnmr') or 0


def rang(g, p):
    """Rang d'apparition, comme relais/balises.py : 1 de loin (grands feux), 2 (cardinales, dangers, feux moyens), 3 de près."""
    if g == 'feu':
        return 1 if p >= 15 else 2 if p >= 8 else 3
    return 2 if g in DANGERS or g in ('nord', 'sud', 'est', 'ouest', 'saines') else 3


def main():
    feux = {f['properties']['inspireid']: f for f in couche('lights')}
    lies, liste = set(), []
    for nom, sorte in COUCHES.items():
        for f in couche(nom):
            lon, lat = f['geometry']['coordinates'][:2]
            if not dedans(lon, lat): continue
            p = f['properties']
            g = LATERALE.get(p.get('catlam')) if sorte == 'lat' else CARDINALE.get(p.get('catcam')) if sorte == 'car' else sorte
            if not g: continue
            feu, portee = '', 0
            for i in str(p.get('lights') or '').split(','):
                if i.strip() in feux: lies.add(i.strip()); feu, portee = decrire(feux[i.strip()])
            liste.append([g, round(lon, 5), round(lat, 5), (p.get('objnam') or '')[:60], feu, rang(g, portee)])
    # Feux qui ne sont portés par aucune marque : phares, feux de jetée. Un feu à secteurs a plusieurs fiches au même point.
    points = {}
    for i, f in feux.items():
        if i in lies: continue
        lon, lat = f['geometry']['coordinates'][:2]
        if not dedans(lon, lat): continue
        k = (round(lon, 4), round(lat, 4))
        if k not in points or (f['properties'].get('valnmr') or 0) > (points[k]['properties'].get('valnmr') or 0): points[k] = f   # le secteur qui porte le plus loin
    for f in points.values():
        lon, lat = f['geometry']['coordinates'][:2]; feu, portee = decrire(f)
        liste.append(['feu', round(lon, 5), round(lat, 5), '', feu, rang('feu', portee)])
    print(len(liste), 'marques et feux gardés :', Counter(b[0] for b in liste))
    if len(liste) < 200:
        sys.exit('relevé presque vide : fichier précédent gardé')
    liste.sort(key=lambda b: (b[5], b[0], b[1]))
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump({'date': datetime.date.today().isoformat(), 'source': 'Shom, balisage (Licence Ouverte)', 'champs': ['genre', 'lon', 'lat', 'nom', 'feu', 'rang'], 'liste': liste},
                  s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
