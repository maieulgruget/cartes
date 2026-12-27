#!/usr/bin/env python3
"""Télécharge un hiver de relevés d'Infoclimat, sept jours à la fois, et les réunit dans un seul fichier CSV.

   python infoclimat_export.py --du 2024-12-01 --au 2025-02-28

À lancer sur un ordinateur, depuis la connexion internet pour laquelle la clé a été créée (https://www.infoclimat.fr/opendata/).
La clé est demandée au lancement. Elle n'est ni affichée ni enregistrée. Python 3.8 ou plus, rien d'autre à installer.
Arrêté en route, le script reprend où il en était. Le fichier obtenu s'ajoute dans la page nuit-froide/analyse/, « Ajouter des relevés »."""
import argparse, datetime as dt, getpass, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ADRESSE = 'https://www.infoclimat.fr/opendata/'
STATIONS = '000FD 000OA 000UF 000VE 000WJ 000WK 000XG 000ZE 000ZW STATIC0015 STATIC0076 STATIC0184 STATIC0213 STATIC0305 STATIC0331'.split()
PAUSE, ESSAIS = 6, 3     # secondes entre deux demandes ; essais par demande


def demander(cle, stations, a, b):
    q = [('method', 'get'), ('format', 'csv')] + [('stations[]', s) for s in stations] + [('start', a), ('end', b), ('token', cle)]
    r = urllib.request.Request(ADRESSE + '?' + urllib.parse.urlencode(q, safe='[]'), headers={'User-Agent': 'cartes-perso (export open data, usage personnel)'})
    with urllib.request.urlopen(r, timeout=120) as f:
        return f.read().decode('utf-8', 'replace').replace('\r\n', '\n')


def lignes(texte):
    """Sépare les noms de stations, l'en-tête et les relevés."""
    L = [l for l in texte.split('\n') if l.strip()]
    entete = [l for l in L if l.startswith('station_id')]
    return [l for l in L if l.startswith('#')], entete[:2], [l for l in L if l[0] != '#' and not l.startswith('station_id') and l.count(';') >= 5]


def main():
    p = argparse.ArgumentParser(description="Télécharge des relevés d'Infoclimat, sept jours à la fois.")
    p.add_argument('--du', required=True, type=dt.date.fromisoformat, help='premier jour, comme 2024-12-01'); p.add_argument('--au', required=True, type=dt.date.fromisoformat, help='dernier jour, compris')
    p.add_argument('--stations', nargs='+', default=STATIONS, help='identifiants ; par défaut, les quinze trous à froid'); p.add_argument('--dossier', type=Path, default=Path('.'), help='où ranger le résultat')
    o = p.parse_args(); hier = dt.date.today() - dt.timedelta(days=1)
    if o.au > hier: o.au = hier; print(f'Dernier jour ramené à hier, {hier}.')
    if o.au < o.du: sys.exit('Le dernier jour est avant le premier.')
    tranches = []; j = o.du
    while j <= o.au: k = min(o.au, j + dt.timedelta(days=6)); tranches.append((j.isoformat(), k.isoformat())); j = k + dt.timedelta(days=1)
    signe = f'{len(o.stations)}st_{sum(map(ord, "".join(sorted(o.stations)))) % 9973:04d}'     # pour ne pas mélanger deux listes de stations
    morceaux = o.dossier / 'morceaux'; morceaux.mkdir(parents=True, exist_ok=True); fichier = lambda a, b: morceaux / f'{a}_{b}_{signe}.csv'
    reste = [t for t in tranches if not fichier(*t).exists()]
    print(f'{len(tranches)} demandes de sept jours au plus pour {len(o.stations)} stations, {len(tranches) - len(reste)} déjà faites.' + (f' Compte {max(1, round(len(reste) * (PAUSE + 5) / 60))} min.' if reste else ''))
    cle = getpass.getpass('Clé Infoclimat (rien ne s\'affiche quand tu la colles) : ').strip() if reste else ''
    if reste and not cle: sys.exit('Pas de clé, rien n\'a été demandé.')
    cache = lambda t: str(t).replace(cle, '[clé]').replace(urllib.parse.quote_plus(cle), '[clé]') if cle else str(t)
    for i, (a, b) in enumerate(reste, 1):
        for essai in range(1, ESSAIS + 1):
            try: texte = demander(cle, o.stations, a, b); break
            except urllib.error.HTTPError as e:
                if e.code in (401, 403): sys.exit(f'Infoclimat refuse la demande (erreur {e.code}). La clé doit avoir été créée depuis cette connexion internet : crées-en une ici, puis relance.')
                raison = f'erreur {e.code}'
            except (urllib.error.URLError, TimeoutError, OSError) as e: raison = cache(getattr(e, 'reason', e))
            if essai == ESSAIS: sys.exit(f'Du {a} au {b} : {raison}. Relance la même commande plus tard, elle reprendra ici.')
            print(f'  {raison}, nouvel essai dans {30 * essai} s'); time.sleep(30 * essai)
        tete, entete, R = lignes(texte)
        if not entete: sys.exit(f'Du {a} au {b}, la réponse n\'est pas un CSV. Voici son début :\n{cache(texte[:300])}')
        fichier(a, b).write_text(texte, encoding='utf-8'); vues = {l.split(";", 1)[0] for l in R}
        print(f'{i}/{len(reste)}  du {a} au {b} : {len(R)} relevés, {len(vues)} stations'); 
        if i < len(reste): time.sleep(PAUSE)
    noms, entete, tout = {}, [], {}
    for t in tranches:
        h, e, R = lignes(fichier(*t).read_text(encoding='utf-8')); entete = entete or e
        if e and entete and e[0] != entete[0]: sys.exit(f'Les colonnes changent dans {fichier(*t).name} : à regarder avant de réunir.')
        for l in h: noms.setdefault(l, None)
        for l in R: tout[tuple(l.split(';', 2)[:2])] = l
    sortie = o.dossier / f'infoclimat_{o.du}_{o.au}.csv'; sortie.write_text('\n'.join([*noms, *entete, *(tout[k] for k in sorted(tout))]) + '\n', encoding='utf-8')
    print(f'\n{len(tout)} relevés dans {sortie.resolve()} ({sortie.stat().st_size / 1e6:.1f} Mo)')
    n = {}
    for s, _ in tout: n[s] = n.get(s, 0) + 1
    att = ((o.au - o.du).days + 1) * 144
    for s in o.stations: print(f'  {s:<11} {n.get(s, 0):>7}  {min(100, round(100 * n.get(s, 0) / att)):>3} % du pas de dix minutes')


if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: sys.exit('\nArrêté. Relance la même commande pour reprendre.')
