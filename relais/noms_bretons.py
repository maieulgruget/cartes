#!/usr/bin/env python3
"""Noms bretons des lieux d'une côte, d'après OpenStreetMap (attribut name:br), pour le fond « En breton » (socle/breton.js).

    python3 relais/noms_bretons.py marees          (écrit marees/noms-bretons.json)

Source : OpenStreetMap (ODbL), service Overpass. Chaque objet qui porte un nom breton est gardé avec son nom courant, son
nom breton et sa sorte : c commune, v village ou hameau, l lieu-dit, r côte et relief (cap, île, rocher, plage, baie),
e eau. Les voies (plaques de rue bilingues), les bâtiments et services traduits et les lignes de transport sont comptés
mais écartés. La base de référence est KerOfis, de l'Office public de la langue bretonne, qui n'est pas en
téléchargement libre : à demander à l'Office.
Le fichier du 21/12/2026 a été trié à la main d'après ce script et la liste des communes de l'IGN ; les règles de tri
ci-dessous n'ont pas encore tourné contre le service : à relire au premier relevé mensuel.
"""
import datetime, json, sys, time, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

ZONES = {
    # sud, ouest, nord, est : de Bréhat au cap Fréhel, arrière-pays compris
    'marees': (48.20, -3.75, 49.25, -1.65),
}
SERVEURS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}
COTE = {'cape', 'peninsula', 'bay', 'beach', 'reef', 'rock', 'stone', 'peak', 'hill', 'ridge', 'cliff', 'valley', 'strait', 'shoal', 'sand', 'wood', 'heath'}


def sorte(t):
    if (t.get('boundary') == 'administrative' and t.get('admin_level') == '8') or t.get('place') in ('city', 'town', 'municipality'): return 'c'
    if t.get('boundary') or t.get('route') or t.get('type') in ('route', 'superroute'): return None   # autres limites, lignes de car ou de train
    if t.get('place') in ('village', 'suburb', 'quarter', 'neighbourhood', 'hamlet'): return 'v'
    if t.get('place') in ('locality', 'isolated_dwelling', 'farm'): return 'l'
    if t.get('place') in ('island', 'islet', 'archipelago') or t.get('natural') in COTE: return 'r'
    if t.get('waterway') or t.get('natural') in ('water', 'spring', 'wetland'): return 'e'
    if t.get('highway'): return 'voie'
    return None


def lire(zone):
    q = f'[out:json][timeout:170];(nwr["name:br"]({",".join(map(str, zone))}););out tags center;'
    for essai in range(6):
        url = SERVEURS[essai % len(SERVEURS)]
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers=UA), timeout=200) as r:
                return json.load(r)['elements']
        except Exception as e:
            print(url, e, flush=True); time.sleep(15)
    sys.exit('Overpass ne répond pas : fichier précédent gardé')


def main():
    nom = sys.argv[1]
    garde, voies, autres = {}, 0, 0
    for el in lire(ZONES[nom]):
        t = el.get('tags', {}); br = (t.get('name:br') or '').strip(); fr = (t.get('name') or t.get('name:fr') or '').strip()
        lon, lat = (el.get('lon'), el.get('lat')) if el['type'] == 'node' else ((el.get('center') or {}).get('lon'), (el.get('center') or {}).get('lat'))
        if not br or lon is None: continue
        s = sorte(t)
        if s == 'voie': voies += 1; continue
        if s is None: autres += 1; continue
        # Un même lieu a souvent deux objets (le bourg et le contour de la commune) : on garde la sorte la plus importante.
        cle = (fr.lower(), br.lower()) if s == 'c' else (fr.lower(), br.lower(), round(lon, 2), round(lat, 2))
        rang = 'cvrel'.index(s)
        if cle in garde and garde[cle][0] <= rang: continue
        garde[cle] = (rang, [s, round(lon, 4), round(lat, 4), fr[:70], br[:70]])
    communes = {x[3].lower() for r, x in garde.values() if x[0] == 'c'}
    liste = [x for r, x in sorted(garde.values(), key=lambda v: (v[0], v[1][3])) if not (x[0] == 'v' and x[3].lower() in communes)]   # le bourg d'une commune déjà gardée
    cpt = Counter(x[0] for x in liste)
    print(len(liste), 'noms gardés :', dict(cpt), '; voies écartées :', voies, '; bâtiments, services et autres écartés :', autres)
    if len(liste) < 30: sys.exit('relevé presque vide : fichier précédent gardé')
    sortie = Path(__file__).resolve().parent.parent / nom / 'noms-bretons.json'
    sortie.write_text(json.dumps({'date': datetime.date.today().isoformat(), 'source': 'OpenStreetMap (ODbL), attribut name:br', 'zone': [ZONES[nom][1], ZONES[nom][0], ZONES[nom][3], ZONES[nom][2]], 'champs': ['sorte', 'lon', 'lat', 'nom', 'breton'],
                                  'sortes': {'c': 'commune', 'v': 'village ou hameau', 'r': 'côte et relief', 'e': 'eau', 'l': 'lieu-dit'}, 'liste': liste}, ensure_ascii=False, separators=(',', ':')))
    print(sortie, sortie.stat().st_size, 'octets')


main()
