#!/usr/bin/env python3
"""Noms bretons des lieux d'une côte, d'après OpenStreetMap (attribut name:br), pour un futur thème « Noms bretons ».

    python3 relais/noms_bretons.py marees          (écrit marees/noms-bretons.json)

Source : OpenStreetMap (ODbL), service Overpass. Chaque objet qui porte un nom breton est gardé avec son nom courant, son
nom breton et sa sorte : commune, village ou hameau, lieu-dit, relief et côte (cap, île, rocher, plage, baie), eau, voie,
autre. Les voies sont comptées mais écartées du fichier : ce sont surtout des plaques de rue bilingues.
Ce relevé sert d'abord à compter ce qui existe. La base de référence est KerOfis, de l'Office public de la langue
bretonne, qui n'est pas en téléchargement libre : à demander à l'Office.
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
    if t.get('boundary') == 'administrative' or t.get('place') in ('city', 'town', 'municipality'): return 'commune'
    if t.get('place') in ('village', 'suburb', 'quarter', 'neighbourhood', 'hamlet'): return 'village'
    if t.get('place') in ('locality', 'isolated_dwelling', 'farm'): return 'lieu-dit'
    if t.get('place') in ('island', 'islet', 'archipelago') or t.get('natural') in COTE: return 'relief'
    if t.get('waterway') or t.get('natural') in ('water', 'spring', 'wetland'): return 'eau'
    if t.get('highway'): return 'voie'
    return 'autre'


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
    vus, liste, voies = set(), [], 0
    for el in lire(ZONES[nom]):
        t = el.get('tags', {}); br = (t.get('name:br') or '').strip(); fr = (t.get('name') or t.get('name:fr') or '').strip()
        lon, lat = (el.get('lon'), el.get('lat')) if el['type'] == 'node' else ((el.get('center') or {}).get('lon'), (el.get('center') or {}).get('lat'))
        if not br or lon is None: continue
        s = sorte(t)
        if s == 'voie': voies += 1; continue
        if s == 'commune' and el['type'] == 'node' and t.get('place') not in ('city', 'town', 'municipality'): continue
        cle = (s, fr, br, round(lon, 2), round(lat, 2))
        if cle in vus: continue
        vus.add(cle)
        liste.append([s, round(lon, 5), round(lat, 5), fr[:70], br[:70], int(fr.lower() != br.lower())])
    cpt = Counter(x[0] for x in liste)
    print(len(liste), 'noms gardés :', dict(cpt), '; voies écartées :', voies, '; noms bretons différents du nom courant :', sum(x[5] for x in liste))
    if len(liste) < 30: sys.exit('relevé presque vide : fichier précédent gardé')
    liste.sort(key=lambda x: (x[0], x[3]))
    sortie = Path(__file__).resolve().parent.parent / nom / 'noms-bretons.json'
    sortie.write_text(json.dumps({'date': datetime.date.today().isoformat(), 'source': 'OpenStreetMap (ODbL), attribut name:br', 'champs': ['sorte', 'lon', 'lat', 'nom', 'breton', 'different'],
                                  'compte': dict(cpt), 'voies_ecartees': voies, 'liste': liste}, ensure_ascii=False, separators=(',', ':')))
    print(sortie, sortie.stat().st_size, 'octets')


main()
