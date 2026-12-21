#!/usr/bin/env python3
"""Feux d'une côte, pour le thème « Phares » (socle/phares.js) : phares, feux de port, balises et bouées lumineuses.

    python3 relais/phares.py marees          (écrit marees/phares.json)

Source : Shom, base « Balisage » diffusée en WFS (BALISAGE_BDD_WFS), Licence Ouverte. La couche « lights » décrit chaque
feu, secteur par secteur : rythme, couleur, période, séquence exacte (lumière et obscurité, en secondes), portée nominale
en milles, élévation, limites du secteur. Les feux n'y ont pas de nom : il vient du support qui les porte (amer, balise,
bouée), relié par identifiant. Un support peut porter plusieurs feux (un feu principal et un feu de direction).
Les limites de secteur sont des relèvements pris du large vers le feu, comme sur les cartes marines.
"""
import datetime, json, re, sys, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

ZONES = {
    # ouest, sud, est, nord : de Bréhat au cap Fréhel, Roches-Douvres comprises
    'marees': (-3.30, 48.40, -2.15, 49.15),
}
WFS = 'https://services.data.shom.fr/INSPIRE/wfs'
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}
SUPPORTS = {'lndmrk': 'feu', 'bcnlat': 'balise', 'bcncar': 'balise', 'bcnspp': 'balise', 'bcnisd': 'balise', 'boylat': 'bouee', 'boycar': 'bouee',
            'boyspp': 'bouee', 'boyisd': 'bouee', 'boysaw': 'bouee', 'ofsplf': 'feu', 'pylons': 'feu'}
RYTHMES = {1: 'F', 2: 'Fl', 3: 'LFl', 4: 'Q', 5: 'VQ', 6: 'UQ', 7: 'Iso', 8: 'Oc', 9: 'IQ', 10: 'IVQ', 11: 'IUQ', 12: 'Mo',
           13: 'FFl', 14: 'Fl+LFl', 15: 'Oc+Fl', 16: 'FLFl', 17: 'Al.Oc', 18: 'Al.LFl', 19: 'Al.Fl', 20: 'Al', 25: 'Q+LFl', 26: 'VQ+LFl', 27: 'UQ+LFl', 28: 'Al', 29: 'Al.FFl'}
COULEURS = {'1': 'b', '3': 'r', '4': 'v', '6': 'j', '11': 'j'}   # blanc, rouge, vert, jaune (l'orange va avec le jaune)
PETITS = {'Du', 'De', 'Des', 'La', 'Le', 'Les', 'Et', 'Au', 'Aux', "D'", "L'"}


def couche(nom):
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BALISAGE_BDD_WFS:' + nom, 'OUTPUTFORMAT': 'application/json', 'COUNT': 50000}
    with urllib.request.urlopen(urllib.request.Request(WFS + '?' + urllib.parse.urlencode(p), headers=UA), timeout=300) as r:
        return json.load(r)['features']


def nommer(n):
    """« PHARE DU GRAND LEJON » devient « Phare du Grand Lejon » ; un nom déjà en minuscules est gardé."""
    n = (n or '').strip()
    if n.isupper() and len(n) > 4:
        n = ' '.join(m if i and m in PETITS else m for i, m in enumerate(n.title().split())).replace("D'", "d'").replace("L'", "l'")
        n = re.sub(r'\b(Du|De|Des|La|Le|Les|Et|Au|Aux)\b', lambda m: m[0].lower(), n)
        n = n[0].upper() + n[1:]
    return n[:60]


def sequence(s):
    """« 0.50+(2.00) » : une demi-seconde de lumière, deux secondes d'obscurité. Rend [[durée, allumé], ...]."""
    out = []
    for m in re.finditer(r'(\()?(\d+(?:\.\d+)?)\)?', s or ''):
        out.append([float(m[2]), 0 if m[1] else 1])
    return out if out and sum(d for d, _ in out) > 0 else None


def main():
    nom = sys.argv[1]
    o, s, e, n = ZONES[nom]
    dedans = lambda f: f['geometry'] and f['geometry']['type'] == 'Point' and o <= f['geometry']['coordinates'][0] <= e and s <= f['geometry']['coordinates'][1] <= n
    feux = {f['properties']['inspireid']: f for f in couche('lights')}
    liste, vus = [], set()
    for c, genre in SUPPORTS.items():
        for f in couche(c):
            if not dedans(f): continue
            p = f['properties']
            ids = [i.strip() for i in str(p.get('lights') or '').split(',') if i.strip() in feux and i.strip() not in vus]
            if not ids: continue
            vus.update(ids)
            g = genre
            if c == 'lndmrk':
                g = 'eolienne' if str(p.get('catlmk')) == '19' else 'feu'
            groupes = {}
            for i in ids:
                q = feux[i]['properties']
                aero = '6' in str(q.get('catlit') or '').split(',')
                cle = (q.get('litchr'), q.get('siggrp'), q.get('sigper'), aero)
                couleur = next((COULEURS[x] for x in str(q.get('colour') or '').split(',') if x in COULEURS), 'b')
                d = groupes.setdefault(cle, {'r': RYTHMES.get(q.get('litchr'), '') + (q.get('siggrp') if q.get('siggrp') not in (None, '()', '(1)') else ''), 's': []})
                if q.get('sigper'): d['per'] = q['sigper']
                if sequence(q.get('sigseq')) and 'seq' not in d: d['seq'] = sequence(q['sigseq'])
                if q.get('height') and not aero: d['h'] = max(d.get('h', 0), q['height'])
                if aero: d['aero'] = 1; d['h'] = q.get('height') or 0
                sec = [couleur, q.get('valnmr') or 0]
                if q.get('sectr1') is not None and q.get('sectr2') is not None: sec += [q['sectr1'], q['sectr2']]
                d['s'].append(sec)
            fx = sorted(groupes.values(), key=lambda d: -max(x[1] for x in d['s']))
            fx = [d for d in fx if d['r']] or fx   # une fiche sans rythme double le feu principal (feu de secours) : écartée
            portee = max(x[1] for d in fx for x in d['s'])
            # Un phare : une tour dont le feu porte à 10 milles ou plus. En dessous : feu de port, de jetée, de direction.
            if g == 'feu' and portee >= 10 and not all(d.get('aero') for d in fx): g = 'phare'
            lon, lat = f['geometry']['coordinates'][:2]
            liste.append({'n': nommer(p.get('objnam')), 'g': g, 'll': [round(lon, 5), round(lat, 5)], 'p': portee, 'f': fx})
    liste.sort(key=lambda x: (-x['p'], x['n']))
    print(len(liste), 'supports éclairés,', len(vus), 'feux ;', Counter(x['g'] for x in liste))
    for x in liste[:12]: print('  ', x['n'], x['g'], x['p'], [(d['r'], d.get('per'), d.get('h'), len(d['s'])) for d in x['f']])
    if len(liste) < 20: sys.exit('relevé presque vide : fichier précédent gardé')
    sortie = Path(__file__).resolve().parent.parent / nom / 'phares.json'
    sortie.write_text(json.dumps({'date': datetime.date.today().isoformat(), 'source': 'Shom, base Balisage (Licence Ouverte)', 'bornes': [o, s, e, n], 'liste': liste}, ensure_ascii=False, separators=(',', ':')))
    print(sortie, sortie.stat().st_size, 'octets')


main()
